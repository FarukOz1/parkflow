"""How often does the space camera get space + plate right? (synthetic frames)

    python eval_space_camera.py --frames 40 --json results/space_camera.json

For every bay of every rendered frame we compare the result with the truth:
  status correct   : free/occupied right
  plate correct    : occupied bay, the exact plate was read
  wrong plate      : a DIFFERENT valid plate was read (the dangerous error)
Synthetic numbers only prove the pipeline works; real photos must be measured too.
"""
from __future__ import annotations

import argparse
import json
import random
import time
from pathlib import Path

from space_camera import analyze, load_cameras, render_camera
from synth import random_plate


def main():
    ap = argparse.ArgumentParser()
    ap.add_argument("--frames", type=int, default=30)
    ap.add_argument("--seed", type=int, default=1)
    ap.add_argument("--json")
    a = ap.parse_args()
    rng = random.Random(a.seed)
    cams = list(load_cameras().values())
    n = status_ok = occ = plate_ok = wrong_plate = no_plate = sign_ok = 0
    times = []
    for f in range(a.frames):
        cam = cams[f % len(cams)]
        cars = {s: random_plate(rng) for s in cam["spaces"] if rng.random() < 0.5}
        frame = render_camera(cam, cars, seed=f)
        t0 = time.perf_counter()
        res = analyze(frame, cam)
        times.append(time.perf_counter() - t0)
        by_space = {b["space"]: b for b in res["bays"]}
        for sid in cam["spaces"]:
            n += 1
            b = by_space.get(sid)
            sign_ok += b is not None
            truth = cars.get(sid)
            got_status = b["status"] if b else "free"
            status_ok += got_status == ("occupied" if truth else "free")
            if truth:
                occ += 1
                got = b["plate"] if b else None
                plate_ok += got == truth
                wrong_plate += got is not None and got != truth
                no_plate += got is None
    out = {
        "bays": n, "signs_read": round(sign_ok / n, 3), "status_accuracy": round(status_ok / n, 3),
        "occupied_bays": occ, "plate_accuracy": round(plate_ok / max(occ, 1), 3),
        "wrong_plate_rate": round(wrong_plate / max(occ, 1), 3), "no_plate_rate": round(no_plate / max(occ, 1), 3),
        "seconds_per_frame": round(sum(times) / len(times), 2), "data": "synthetic",
    }
    print(json.dumps(out, indent=2))
    if a.json:
        Path(a.json).parent.mkdir(parents=True, exist_ok=True)
        Path(a.json).write_text(json.dumps(out, indent=2))


if __name__ == "__main__":
    main()
