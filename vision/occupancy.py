"""Slot-level occupancy detection (report §3.3, §4.2, objective O1).

Pipeline: space polygons from config -> crop each space from the frame ->
classify free/occupied -> temporal smoothing (SpaceState) -> publish only changes.

The classifier is either the small CNN in ml/ (trained on PKLot / CNRPark-EXT /
our own crops, pass --model) or the simple OpenCV baseline (see classifier.py).

Usage:
    python occupancy.py --config config/spaces_B2.json --video videos/B2.mp4 [--model models/occupancy.pt]
"""
from __future__ import annotations

import argparse
import json
from pathlib import Path


class SpaceState:
    """Changes status only after `needed` consecutive identical predictions,
    so people walking by or passing shadows do not cause flickering."""

    def __init__(self, needed: int = 5, status: str = "free"):
        self.status, self.count, self.needed = status, 0, needed

    def update(self, predicted: str) -> bool:
        if predicted == self.status:
            self.count = 0
            return False
        self.count += 1
        if self.count >= self.needed:
            self.status, self.count = predicted, 0
            return True  # status changed -> send event
        return False


def crop_space(frame, polygon, size=(96, 96)):
    import cv2
    import numpy as np

    pts = np.array(polygon, dtype=np.int32)
    mask = np.zeros(frame.shape[:2], dtype=np.uint8)
    cv2.fillPoly(mask, [pts], 255)
    x, y, w, h = cv2.boundingRect(pts)
    roi = cv2.bitwise_and(frame, frame, mask=mask)[y:y + h, x:x + w]
    return cv2.resize(roi, size)




def run(config_path: str, video: str | None, publisher=None, every_n: int = 5, show: bool = False,
        model: str | None = None, needed: int = 5) -> list[dict]:
    """Process a video and return the list of published status changes."""
    import cv2
    import numpy as np
    from classifier import make_classifier

    classify = make_classifier(model)
    changes = []

    cfg = json.loads(Path(config_path).read_text())
    states = {s["id"]: SpaceState(needed) for s in cfg["spaces"]}
    cap = cv2.VideoCapture(video or cfg["source"])
    frame_no = 0
    while True:
        ok, frame = cap.read()
        if not ok:
            break
        frame_no += 1
        if frame_no % every_n:
            continue  # analysing every frame is unnecessary for parking
        for space in cfg["spaces"]:
            status, conf = classify(crop_space(frame, space["polygon"]))
            if states[space["id"]].update(status):
                print(f"[{cfg['level']}] frame {frame_no}: {space['code']} -> {status} ({conf})")
                changes.append({"frame": frame_no, "spaceId": space["id"], "status": status, "confidence": conf})
                if publisher:
                    publisher.occupancy(space["id"], status, conf)
            if show:
                color = (0, 0, 255) if states[space["id"]].status == "occupied" else (0, 200, 0)
                cv2.polylines(frame, [np.array(space["polygon"], dtype=np.int32)], True, color, 2)
        if show:
            cv2.imshow("ParkFlow occupancy", frame)
            if cv2.waitKey(1) & 0xFF == ord("q"):
                break
    cap.release()
    return changes


if __name__ == "__main__":
    from publisher import Publisher

    ap = argparse.ArgumentParser()
    ap.add_argument("--config", required=True)
    ap.add_argument("--video")
    ap.add_argument("--show", action="store_true")
    ap.add_argument("--model", help="CNN checkpoint (default: OpenCV baseline)")
    ap.add_argument("--dry-run", action="store_true", help="do not send events to the backend")
    a = ap.parse_args()
    run(a.config, a.video, None if a.dry_run else Publisher(), show=a.show, model=a.model)
