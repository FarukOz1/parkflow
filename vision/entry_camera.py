"""Entry gate camera: reads licence plates and sends an "entry" event (report §4.1, FR2).

Pipeline: frame -> read_plate (OpenCV + Tesseract, plate_reader.py) -> GateTracker
(majority vote over several frames of the same vehicle, one event per visit) ->
Publisher.entry -> backend creates the parking session and notifies the driver.

    # a recorded gate video (or a synthetic one: python synth.py gate)
    python entry_camera.py --video videos/synthetic_gate.mp4

    # still photos, one vehicle per photo (files and/or folders)
    python entry_camera.py --images photos/car1.jpg photos/more/

    # live: the iPhone as the gate camera (macOS Continuity Camera), or camera N
    python entry_camera.py --camera auto
    python entry_camera.py --list-cameras

    # a video played back as if it were a live camera (for testing the live mode)
    python entry_camera.py --video videos/synthetic_gate.mp4 --live

    --dry-run       read plates but do not send anything to the backend
    --every-n 2     run OCR on every 2nd frame (OCR takes ~70 ms per frame)
"""
from __future__ import annotations

import argparse
import time
from pathlib import Path

from plate_reader import PlateVoter, normalize_plate

IMAGE_EXT = {".jpg", ".jpeg", ".png", ".bmp", ".webp"}


class GateTracker:
    """Turns per-frame plate readings into one entry event per vehicle.

    - While a vehicle is in front of the camera its readings are collected and the
      plate is published as soon as `min_votes` readings agree (PlateVoter).
    - After `gap` processed frames without any plate the vehicle has driven on, so
      the voter is reset for the next vehicle.
    - The same plate is not published again within `cooldown_s` (a car waiting at
      the barrier, or reversing, must not open two sessions).
    """

    def __init__(self, min_votes: int = 3, gap: int = 5, cooldown_s: float = 120):
        self.voter = PlateVoter(min_votes=min_votes)
        self.gap, self.cooldown_s = gap, cooldown_s
        self.misses = 0
        self.published_this_visit = False
        self.last_sent: dict[str, float] = {}

    def update(self, raw_plate: str | None, t_s: float) -> str | None:
        plate = normalize_plate(raw_plate)
        if plate is None:
            self.misses += 1
            if self.misses >= self.gap:          # gate is empty again
                self.voter.reset()
                self.published_this_visit = False
            return None
        self.misses = 0
        best = self.voter.add(plate)
        if best is None or self.published_this_visit:
            return None
        self.published_this_visit = True
        # the same plate, or a near-identical one (a misread of the car we just
        # let in, e.g. "34 GG 2259" vs "14 GG 2259"), is not published again
        # within cooldown_s
        for sent, at in self.last_sent.items():
            if t_s - at < self.cooldown_s and _similar(sent, best):
                return None
        self.last_sent[best] = t_s
        return best


def _similar(a: str, b: str) -> bool:
    """Same plate or at most 2 character edits apart (spaces ignored)."""
    a, b = a.replace(" ", ""), b.replace(" ", "")
    prev = list(range(len(b) + 1))
    for i, ca in enumerate(a, 1):
        cur = [i]
        for j, cb in enumerate(b, 1):
            cur.append(min(prev[j] + 1, cur[j - 1] + 1, prev[j - 1] + (ca != cb)))
        prev = cur
    return prev[-1] <= 2


def _send(publisher, plate: str, source: str, frame=None, found=None, ms=None) -> dict:
    if publisher is None:
        print(f"[dry-run] {source}: {plate}")
        return {"plate": plate}
    snapshot = None
    if frame is not None:
        from plate_reader import annotate
        snapshot = annotate(frame, found)
    res = publisher.entry(plate, image_jpeg=snapshot, ms=ms)
    if "error" in res:
        print(f"{source}: {plate} -> backend error {res['error']}: {res.get('body', '')[:120]}")
    else:
        s = res.get("session", {})
        print(f"{source}: {plate} -> session {s.get('id')} ({s.get('state')})")
    return res


def run_images(paths: list[str], publisher) -> list[dict]:
    """Each photo is one vehicle: read once, publish if a valid plate was found."""
    import cv2
    from plate_reader import read_plate_detailed

    files: list[Path] = []
    for p in map(Path, paths):
        files += sorted(f for f in p.rglob("*") if f.suffix.lower() in IMAGE_EXT) if p.is_dir() else [p]
    results = []
    for f in files:
        frame = cv2.imread(str(f))
        t0 = time.perf_counter()
        found = read_plate_detailed(frame)
        ms = (time.perf_counter() - t0) * 1000
        plate = found["plate"] if found else None
        if plate:
            _send(publisher, plate, f"{f.name} ({ms:.0f} ms)", frame, found, ms)
        else:
            print(f"{f.name} ({ms:.0f} ms): no plate read")
        results.append({"file": str(f), "plate": plate})
    return results


def run_stream(source, publisher, every_n: int = 2, min_votes: int = 3, gap: int = 5,
               cooldown_s: float = 120, show: bool = False) -> list[dict]:
    """Video file or camera index. Returns the list of published entries."""
    import cv2
    from plate_reader import read_plate_detailed

    cap = cv2.VideoCapture(source)
    if not cap.isOpened():
        raise SystemExit(f"cannot open video source {source!r}")
    live = isinstance(source, int)
    fps = cap.get(cv2.CAP_PROP_FPS) or 10
    tracker = GateTracker(min_votes=min_votes, gap=gap, cooldown_s=cooldown_s)
    published, i, t_start = [], 0, time.time()
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        i += 1
        if i % every_n:
            continue
        t_s = time.time() - t_start if live else i / fps
        t0 = time.perf_counter()
        found = read_plate_detailed(frame)
        ms = (time.perf_counter() - t0) * 1000
        plate = tracker.update(found["plate"] if found else None, t_s)
        if plate:
            _send(publisher, plate, f"t={t_s:6.1f}s", frame, found, ms)
            published.append({"t": round(t_s, 1), "plate": plate})
        if show:
            cv2.putText(frame, plate or "", (20, 40), cv2.FONT_HERSHEY_SIMPLEX, 1.2, (0, 200, 0), 3)
            cv2.imshow("ParkFlow entry camera", frame)
            if cv2.waitKey(1) & 0xFF == ord("q"):
                break
    cap.release()
    return published


class LatestFrame:
    """Reads the camera in a background thread and keeps only the newest frame,
    so slow OCR never makes us process old, buffered frames (live delay stays low).
    A video file is played back at its own speed, like a camera."""

    def __init__(self, source):
        import threading
        import cv2

        self.cap = cv2.VideoCapture(source)
        if not self.cap.isOpened():
            raise SystemExit(f"cannot open video source {source!r}")
        self.is_file = isinstance(source, str)
        self.fps = self.cap.get(cv2.CAP_PROP_FPS) or 30
        self.frame, self.n, self.done = None, 0, False
        self.lock = threading.Lock()
        threading.Thread(target=self._loop, daemon=True).start()

    def _loop(self):
        while not self.done:
            ok, frame = self.cap.read()
            if not ok:
                self.done = True
                break
            with self.lock:
                self.frame, self.n = frame, self.n + 1
            if self.is_file:
                time.sleep(1 / self.fps)

    def latest(self, after: int):
        """Newest frame newer than frame number `after` (waits briefly), or (None, after)."""
        for _ in range(200):
            with self.lock:
                if self.frame is not None and self.n > after:
                    return self.frame, self.n
            if self.done:
                return None, after
            time.sleep(0.005)
        return None, after

    def close(self):
        self.done = True
        self.cap.release()


def run_live(source, publisher, min_votes: int = 3, gap: int = 4, cooldown_s: float = 20,
             frame_every_s: float = 0.8, max_width: int = 1280) -> list[dict]:
    """Live gate camera: reads plates continuously and streams a small preview to the
    operator panel (backend keeps only the newest preview in memory)."""
    import cv2
    from plate_reader import annotate, read_plate_detailed

    cam = LatestFrame(source)
    tracker = GateTracker(min_votes=min_votes, gap=gap, cooldown_s=cooldown_s)
    published, n, t_start, last_preview, last_status = [], 0, time.time(), 0.0, 0.0
    print("Kamera açıldı. Plakayı kameraya gösterin (durdurmak için Ctrl+C).")
    try:
        while True:
            frame, n = cam.latest(n)
            if frame is None:
                if cam.done:
                    break
                continue
            if frame.shape[1] > max_width:
                frame = cv2.resize(frame, (max_width, int(frame.shape[0] * max_width / frame.shape[1])),
                                   interpolation=cv2.INTER_AREA)
            t0 = time.perf_counter()
            found = read_plate_detailed(frame)
            ms = (time.perf_counter() - t0) * 1000
            now = time.time()
            plate = tracker.update(found["plate"] if found else None, now - t_start)
            if plate:
                _send(publisher, plate, f"{time.strftime('%H:%M:%S')} ({ms:.0f} ms)", frame, found, ms)
                published.append({"t": round(now - t_start, 1), "plate": plate})
            elif found and not tracker.published_this_visit and now - last_status > 1:
                print(f"  görülen: {found['plate']} (oylanıyor...)")
                last_status = now
            if publisher is not None and now - last_preview >= frame_every_s:
                publisher.gate_frame(annotate(frame, found, max_width=720, quality=70))
                last_preview = now
    except KeyboardInterrupt:
        pass
    finally:
        cam.close()
    return published


def main(argv=None):
    from publisher import Publisher

    ap = argparse.ArgumentParser(description=__doc__, formatter_class=argparse.RawDescriptionHelpFormatter)
    src = ap.add_mutually_exclusive_group(required=True)
    src.add_argument("--video", help="recorded gate video")
    src.add_argument("--camera", help="'auto' (iPhone via Continuity Camera if present) or a camera number")
    src.add_argument("--list-cameras", action="store_true", help="show camera numbers and names")
    src.add_argument("--images", nargs="+", help="photos and/or folders, one vehicle per photo")
    ap.add_argument("--every-n", type=int, default=2)
    ap.add_argument("--min-votes", type=int, default=3)
    ap.add_argument("--cooldown", type=float, default=120, help="seconds before the same plate can enter again")
    ap.add_argument("--show", action="store_true", help="preview window (needs opencv-python, not -headless)")
    ap.add_argument("--dry-run", action="store_true", help="do not send events to the backend")
    ap.add_argument("--live", action="store_true", help="with --video: play it back like a live camera")
    a = ap.parse_args(argv)

    if a.list_cameras:
        from cameras import list_cameras
        for c in list_cameras():
            print(f'{c["index"]}: {c["name"]}  [{c["model"]}]{"  <- iPhone" if c["continuity"] else ""}')
        return []
    publisher = None if a.dry_run else Publisher()
    if a.images:
        return run_images(a.images, publisher)
    if a.camera is not None:
        from cameras import pick_camera
        index, name = pick_camera(a.camera)
        print(f"Kamera: {index} - {name}")
        out = run_live(index, publisher, min_votes=a.min_votes, cooldown_s=a.cooldown)
    elif a.live:
        out = run_live(a.video, publisher, min_votes=a.min_votes, cooldown_s=a.cooldown)
    else:
        out = run_stream(a.video, publisher, every_n=a.every_n, min_votes=a.min_votes,
                         cooldown_s=a.cooldown, show=a.show)
    print(f"{len(out)} vehicle(s) published")
    return out


if __name__ == "__main__":
    main()
