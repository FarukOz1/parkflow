"""Synthetic data for developing and testing the pipeline without cameras.

IMPORTANT: numbers measured on synthetic data only prove that the code works.
They are NOT the accuracy results for the report; those must come from PKLot /
CNRPark-EXT and our own recorded images (Table 5.3.1).

    python synth.py crops --out data/synthetic --n 1500      # labelled crops for ml.train
    python synth.py video --config config/spaces_B2.json      # top-down video + ground truth
    python synth.py plates --out data/plates_synth --n 200    # Turkish plate images for OCR eval
    python synth.py gate --cars 6                             # entry gate video + truth (entry_camera.py)
"""
from __future__ import annotations

import argparse
import json
import random
import string
import zlib
from pathlib import Path

import cv2
import numpy as np

CAR_COLORS = [(40, 40, 40), (230, 230, 230), (180, 180, 185), (30, 30, 160), (150, 60, 20),
              (20, 90, 30), (200, 200, 200), (60, 60, 70), (20, 20, 200), (0, 140, 220)]


def floor(h, w, rng):
    base = rng.integers(95, 150)
    img = np.full((h, w, 3), base, np.uint8).astype(np.int16)
    img += rng.normal(0, 6, (h, w, 1)).astype(np.int16)          # concrete texture
    if rng.random() < 0.4:                                         # oil stain
        cv2.ellipse(img, (int(rng.integers(0, w)), int(rng.integers(0, h))),
                    (int(rng.integers(5, 25)), int(rng.integers(5, 25))), 0, 0, 360, (int(base) - 30,) * 3, -1)
    return np.clip(img, 0, 255).astype(np.uint8)


def draw_lines(img, x0, y0, x1, y1):
    cv2.line(img, (x0, y0), (x0, y1), (235, 235, 235), 4)
    cv2.line(img, (x1, y0), (x1, y1), (235, 235, 235), 4)


def draw_car(img, cx, cy, w, h, rng):
    color = tuple(int(c) for c in CAR_COLORS[rng.integers(len(CAR_COLORS))])
    x0, y0 = int(cx - w / 2), int(cy - h / 2)
    cv2.rectangle(img, (x0 + 4, y0 + 6), (x0 + w + 6, y0 + h + 8), (35, 35, 35), -1)          # shadow
    cv2.rectangle(img, (x0, y0), (x0 + w, y0 + h), color, -1, lineType=cv2.LINE_AA)            # body
    glass = (50, 45, 40)
    cv2.rectangle(img, (x0 + 6, y0 + int(h * .18)), (x0 + w - 6, y0 + int(h * .36)), glass, -1)  # windscreen
    cv2.rectangle(img, (x0 + 8, y0 + int(h * .70)), (x0 + w - 8, y0 + int(h * .82)), glass, -1)  # rear window
    cv2.line(img, (x0 + 3, y0 + int(h * .4)), (x0 + 3, y0 + int(h * .65)), (20, 20, 20), 2)
    cv2.line(img, (x0 + w - 3, y0 + int(h * .4)), (x0 + w - 3, y0 + int(h * .65)), (20, 20, 20), 2)
    hl = (210, 240, 255)
    cv2.circle(img, (x0 + 8, y0 + 4), 3, hl, -1)
    cv2.circle(img, (x0 + w - 8, y0 + 4), 3, hl, -1)


def draw_person(img, rng):
    h, w = img.shape[:2]
    cv2.circle(img, (int(rng.integers(0, w)), int(rng.integers(0, h))), int(rng.integers(6, 12)),
               tuple(int(c) for c in rng.integers(0, 255, 3)), -1)


def lighting(img, rng):
    out = img.astype(np.float32) * rng.uniform(0.55, 1.3) + rng.uniform(-25, 25)
    if rng.random() < 0.4:                                         # pillar shadow
        h, w = img.shape[:2]
        x = int(rng.integers(0, w)); bw = int(rng.integers(w // 6, w // 2))
        out[:, x:x + bw] *= rng.uniform(0.45, 0.8)
    return np.clip(out, 0, 255).astype(np.uint8)


def make_crop(occupied: bool, rng, size=(140, 220)):
    w, h = size
    img = floor(h, w, rng)
    draw_lines(img, 2, 0, w - 3, h)
    if occupied:
        cw = int(w * rng.uniform(0.62, 0.8)); ch = int(h * rng.uniform(0.65, 0.85))
        draw_car(img, w // 2 + int(rng.integers(-8, 9)), h // 2 + int(rng.integers(-10, 11)), cw, ch, rng)
    elif rng.random() < 0.15:
        draw_person(img, rng)                                       # hard negative
    return lighting(img, rng)


def cmd_crops(a):
    rng = np.random.default_rng(a.seed)
    out = Path(a.out)
    for lot in ("lotA", "lotB"):                                    # two "car parks" for group split
        for label in ("empty", "occupied"):
            (out / lot / label).mkdir(parents=True, exist_ok=True)
    for i in range(a.n):
        lot = "lotA" if i % 2 else "lotB"
        occ = bool(rng.random() < 0.5)
        cv2.imwrite(str(out / lot / ("occupied" if occ else "empty") / f"{i:05d}.png"), make_crop(occ, rng))
    print(f"wrote {a.n} crops to {out}")


def cmd_video(a):
    """Top-down video of one level following its config; cars arrive and leave."""
    rng = np.random.default_rng(a.seed)
    cfg = json.loads(Path(a.config).read_text())
    W, H = cfg.get("frameSize", [1280, 720])
    fps, seconds = 10, a.seconds
    base = floor(H, W, rng)
    for s in cfg["spaces"]:
        xs = [p[0] for p in s["polygon"]]; ys = [p[1] for p in s["polygon"]]
        draw_lines(base, min(xs), min(ys), max(xs), max(ys))
    # timeline: every space toggles a couple of times at random seconds
    events = []
    occupied = {s["id"]: bool(rng.random() < 0.4) for s in cfg["spaces"]}
    initial = dict(occupied)
    for s in cfg["spaces"]:
        for t in sorted(rng.choice(np.arange(3, seconds - 3), size=int(rng.integers(0, 3)), replace=False)):
            events.append((int(t), s["id"]))
    events.sort()
    # same car look in every frame: one fixed seed per space (changes on each arrival)
    car_seed = {s["id"]: zlib.crc32(s["id"].encode()) for s in cfg["spaces"]}
    out = Path(a.out or f"videos/synthetic_{cfg['level']}.mp4")
    out.parent.mkdir(parents=True, exist_ok=True)
    vw = cv2.VideoWriter(str(out), cv2.VideoWriter_fourcc(*"mp4v"), fps, (W, H))
    truth, ei = [], 0
    for f in range(fps * seconds):
        t = f / fps
        while ei < len(events) and events[ei][0] <= t:
            sid = events[ei][1]
            occupied[sid] = not occupied[sid]
            car_seed[sid] += 1
            truth.append({"second": events[ei][0], "frame": f, "spaceId": sid,
                          "status": "occupied" if occupied[sid] else "free"})
            ei += 1
        frame = base.copy()
        for s in cfg["spaces"]:
            if occupied[s["id"]]:
                xs = [p[0] for p in s["polygon"]]; ys = [p[1] for p in s["polygon"]]
                r = np.random.default_rng(car_seed[s["id"]])
                draw_car(frame, (min(xs) + max(xs)) // 2, (min(ys) + max(ys)) // 2,
                         int((max(xs) - min(xs)) * .72), int((max(ys) - min(ys)) * .78), r)
        if rng.random() < 0.1:
            draw_person(frame, rng)                                 # passers-by -> smoothing test
        noise = rng.normal(0, 3, frame.shape).astype(np.int16)
        vw.write(np.clip(frame.astype(np.int16) + noise, 0, 255).astype(np.uint8))
    vw.release()
    gt = {"video": str(out), "fps": fps, "initial": {k: ("occupied" if v else "free") for k, v in initial.items()},
          "changes": truth}
    out.with_suffix(".truth.json").write_text(json.dumps(gt, indent=2))
    print(f"wrote {out} ({seconds}s) with {len(truth)} status changes; ground truth -> {out.with_suffix('.truth.json')}")


# --- Turkish plates ----------------------------------------------------------------
PLATE_LETTERS = "ABCDEFGHIJKLMNOPRSTUVYZ"   # Turkish plates use no Q, W, X


def random_plate(rng: random.Random) -> str:
    prov = f"{rng.randint(1, 81):02d}"
    n_letters = rng.choice([1, 2, 3])
    letters = "".join(rng.choice(PLATE_LETTERS) for _ in range(n_letters))
    n_digits = {1: 4, 2: rng.choice([3, 4]), 3: rng.choice([2, 3])}[n_letters]
    digits = "".join(rng.choice(string.digits) for _ in range(n_digits))
    return f"{prov} {letters} {digits}"


def render_plate(text: str, rng: random.Random, noise: float = 1.0):
    """White plate with blue 'TR' band, placed on a car front, then distorted."""
    pw, ph = 520, 110
    plate = np.full((ph, pw, 3), 245, np.uint8)
    cv2.rectangle(plate, (0, 0), (pw - 1, ph - 1), (0, 0, 0), 4)
    cv2.rectangle(plate, (4, 4), (52, ph - 5), (160, 60, 0), -1)
    cv2.putText(plate, "TR", (10, ph - 18), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2)
    cv2.putText(plate, text, (68, 80), cv2.FONT_HERSHEY_DUPLEX, 2.0, (15, 15, 15), 5, cv2.LINE_AA)
    scene = np.full((360, 760, 3), [rng.randint(30, 200)] * 3, np.uint8)
    x, y = 120 + rng.randint(-40, 40), 140 + rng.randint(-40, 40)
    scene[y:y + ph, x:x + pw] = plate
    # perspective: the gate camera looks slightly from above / the side
    j = int(25 * noise)
    src = np.float32([[0, 0], [760, 0], [760, 360], [0, 360]])
    dst = np.float32([[rng.randint(0, j), rng.randint(0, j)], [760 - rng.randint(0, j), rng.randint(0, j)],
                      [760 - rng.randint(0, j), 360 - rng.randint(0, j)], [rng.randint(0, j), 360 - rng.randint(0, j)]])
    scene = cv2.warpPerspective(scene, cv2.getPerspectiveTransform(src, dst), (760, 360), borderValue=(60, 60, 60))
    scene = cv2.GaussianBlur(scene, (0, 0), 0.3 + rng.random() * 1.2 * noise)
    scene = np.clip(scene.astype(np.float32) * rng.uniform(0.6, 1.2) + rng.gauss(0, 6 * noise), 0, 255)
    return scene.astype(np.uint8)


def cmd_plates(a):
    rng = random.Random(a.seed)
    out = Path(a.out)
    out.mkdir(parents=True, exist_ok=True)
    labels = []
    for i in range(a.n):
        text = random_plate(rng)
        name = f"{i:04d}.png"
        cv2.imwrite(str(out / name), render_plate(text, rng))
        labels.append(f"{name}\t{text}")
    (out / "labels.tsv").write_text("\n".join(labels) + "\n")
    print(f"wrote {a.n} plate images + labels.tsv to {out}")


def cmd_gate(a):
    """Entry gate video: each car stays ~2.5 s in front of the camera, then the gate is empty."""
    rng = random.Random(a.seed)
    out = Path(a.out or "videos/synthetic_gate.mp4")
    out.parent.mkdir(parents=True, exist_ok=True)
    fps, w, h = 10, 760, 360
    vw = cv2.VideoWriter(str(out), cv2.VideoWriter_fourcc(*"mp4v"), fps, (w, h))
    plates = ["34 ABC 123"] + [random_plate(rng) for _ in range(a.cars - 1)]
    truth = []
    t = 0
    for plate in plates:
        for _ in range(15):                                   # empty gate
            empty = np.full((h, w, 3), 70, np.uint8) + np.uint8(rng.randint(0, 10))
            vw.write(empty); t += 1
        truth.append({"plate": plate, "start_s": round(t / fps, 1)})
        for _ in range(25):                                   # car at the barrier
            vw.write(render_plate(plate, rng, noise=0.5)); t += 1
    vw.release()
    Path(str(out) + ".truth.json").write_text(json.dumps(truth, indent=2))
    print(f"wrote {out} ({t / fps:.0f} s, {len(plates)} cars) + truth")


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    c = sub.add_parser("crops"); c.add_argument("--out", default="data/synthetic"); c.add_argument("--n", type=int, default=1500)
    v = sub.add_parser("video"); v.add_argument("--config", default="config/spaces_B2.json"); v.add_argument("--out"); v.add_argument("--seconds", type=int, default=40)
    p = sub.add_parser("plates"); p.add_argument("--out", default="data/plates_synth"); p.add_argument("--n", type=int, default=200)
    g = sub.add_parser("gate"); g.add_argument("--out"); g.add_argument("--cars", type=int, default=6)
    for s in (c, v, p, g):
        s.add_argument("--seed", type=int, default=0)
    a = ap.parse_args()
    {"crops": cmd_crops, "video": cmd_video, "plates": cmd_plates, "gate": cmd_gate}[a.cmd](a)
