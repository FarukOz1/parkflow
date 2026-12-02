"""Plate recognition accuracy (objective O2, target >= 85%, Table 5.3.1 row 2).

    python eval_plates.py --data data/plates_synth           # labels.tsv: "file<TAB>34 ABC 123"
    python eval_plates.py --data data/plates_real --json results/plates.json

A plate counts as correct only if all characters are read correctly (the report's
definition). Also reports how many images were rejected by the Turkish format
check (no event sent, the gate waits for a better frame) vs. accepted but wrong
(the dangerous case: a wrong plate reaches the backend).
"""
from __future__ import annotations

import argparse
import json
import time
from pathlib import Path

TARGET = 0.85


def main(argv=None):
    import cv2
    from plate_reader import normalize_plate, read_plate

    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True)
    ap.add_argument("--json")
    ap.add_argument("--show-errors", type=int, default=5)
    a = ap.parse_args(argv)

    root = Path(a.data)
    rows = [line.split("\t") for line in (root / "labels.tsv").read_text().splitlines() if line.strip()]
    correct = rejected = wrong = 0
    errors, t0 = [], time.time()
    for name, truth in rows:
        got = normalize_plate(read_plate(cv2.imread(str(root / name))))
        if got == normalize_plate(truth):
            correct += 1
        elif got is None:
            rejected += 1
            errors.append((name, truth, None))
        else:
            wrong += 1
            errors.append((name, truth, got))
    n = max(1, len(rows))
    report = {
        "images": len(rows),
        "accuracy": round(correct / n, 4),
        "rejected_by_format_check": rejected,
        "accepted_but_wrong": wrong,
        "ms_per_image": round(1000 * (time.time() - t0) / n, 1),
        "meets_O2_target": correct / n >= TARGET,
    }
    print(json.dumps(report, indent=2))
    for e in errors[: a.show_errors]:
        print("  error:", e)
    if a.json:
        Path(a.json).write_text(json.dumps(report, indent=2))
    return report


if __name__ == "__main__":
    main()
