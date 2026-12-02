"""Evaluate an occupancy classifier on a labelled test set (Table 5.3.1, row 1).

    python -m ml.evaluate --data data/test --model models/occupancy.pt
    python -m ml.evaluate --data data/test --baseline        # OpenCV edge baseline

Prints accuracy, precision, recall and the confusion matrix, and checks the
success criterion O1 (>= 90%). Use --json to save the numbers for the report.
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path

from .dataset import scan_folders, scan_label_file
from .metrics import binary_report

TARGET = 0.90


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True)
    ap.add_argument("--labels")
    ap.add_argument("--model")
    ap.add_argument("--baseline", action="store_true")
    ap.add_argument("--json")
    a = ap.parse_args(argv)

    import cv2
    from classifier import make_classifier

    clf = make_classifier(None if a.baseline else a.model)
    items = scan_label_file(a.labels, a.data) if a.labels else scan_folders(a.data)
    y_true, y_pred = [], []
    for path, label in items:
        status, _ = clf(cv2.imread(str(path)))
        y_true.append(label)
        y_pred.append(1 if status == "occupied" else 0)

    report = binary_report(y_true, y_pred)
    report["classifier"] = "baseline" if a.baseline or not a.model else a.model
    report["meets_O1_target"] = report["accuracy"] >= TARGET
    print(json.dumps(report, indent=2))
    if a.json:
        Path(a.json).write_text(json.dumps(report, indent=2))
    return report


if __name__ == "__main__":
    main()
