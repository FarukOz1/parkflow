"""Evaluate the full occupancy pipeline (crop -> classify -> smoothing) on a video
with ground truth, as in Table 5.3.1 ("replay recorded video").

    python -m ml.eval_video --config config/spaces_B2.json --video videos/synthetic_B2.mp4 \
        --model models/occupancy.pt

Ground truth file (<video>.truth.json) format, also usable for hand-labelled real
videos:  {"fps": 10, "initial": {"B2-A1": "free", ...},
          "changes": [{"frame": 120, "spaceId": "B2-A1", "status": "occupied"}, ...]}

Reports
* space-state accuracy over all analysed frames (after a short warm-up),
* detected status changes: recall, false changes, and mean detection delay.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path


def timeline(initial: dict, changes: list[dict], space_ids, n_frames: int) -> dict[str, list[str]]:
    state = {sid: initial.get(sid, "free") for sid in space_ids}
    by_frame: dict[int, list[dict]] = {}
    for c in changes:
        by_frame.setdefault(c["frame"], []).append(c)
    out = {sid: [] for sid in space_ids}
    for f in range(1, n_frames + 1):
        for c in by_frame.get(f, []):
            state[c["spaceId"]] = c["status"]
        for sid in space_ids:
            out[sid].append(state[sid])
    return out


def main(argv=None):
    import cv2
    from occupancy import run

    ap = argparse.ArgumentParser()
    ap.add_argument("--config", required=True)
    ap.add_argument("--video", required=True)
    ap.add_argument("--truth")
    ap.add_argument("--model")
    ap.add_argument("--every-n", type=int, default=5)
    ap.add_argument("--needed", type=int, default=5)
    ap.add_argument("--window-s", type=float, default=10, help="max delay to count a change as detected")
    ap.add_argument("--json")
    a = ap.parse_args(argv)

    cfg = json.loads(Path(a.config).read_text())
    truth = json.loads(Path(a.truth or Path(a.video).with_suffix(".truth.json")).read_text())
    fps = truth.get("fps", 10)
    n_frames = int(cv2.VideoCapture(a.video).get(cv2.CAP_PROP_FRAME_COUNT))
    ids = [s["id"] for s in cfg["spaces"]]

    detected = run(a.config, a.video, every_n=a.every_n, model=a.model, needed=a.needed)
    true_tl = timeline(truth["initial"], truth["changes"], ids, n_frames)
    det_tl = timeline({}, detected, ids, n_frames)  # pipeline starts with every space "free"

    warmup = a.every_n * a.needed + 1  # frames needed before the first decision is possible
    total = correct = 0
    for sid in ids:
        for f in range(warmup, n_frames, a.every_n):
            total += 1
            correct += det_tl[sid][f] == true_tl[sid][f]

    # change detection (ignore the initial "free -> occupied" events during warm-up)
    window = int(a.window_s * fps)
    real_detected = [d for d in detected if d["frame"] > warmup + a.every_n * a.needed]
    used, delays = set(), []
    for t in truth["changes"]:
        for i, d in enumerate(real_detected):
            if i not in used and d["spaceId"] == t["spaceId"] and d["status"] == t["status"] \
                    and 0 <= d["frame"] - t["frame"] <= window:
                used.add(i)
                delays.append((d["frame"] - t["frame"]) / fps)
                break
    report = {
        "classifier": a.model or "baseline",
        "frames": n_frames,
        "state_accuracy": round(correct / max(total, 1), 4),
        "true_changes": len(truth["changes"]),
        "detected_changes": len(delays),
        "change_recall": round(len(delays) / max(1, len(truth["changes"])), 4),
        "false_changes": len(real_detected) - len(used),
        "mean_detection_delay_s": round(sum(delays) / len(delays), 2) if delays else None,
    }
    print(json.dumps(report, indent=2))
    if a.json:
        Path(a.json).write_text(json.dumps(report, indent=2))
    return report


if __name__ == "__main__":
    main()
