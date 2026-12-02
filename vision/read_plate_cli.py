"""Reads one image from stdin and prints JSON for the backend's photo upload
(operator panel "Entry camera" card):

    {"plate": "34 ABC 123" | null, "ms": 152, "image": "<base64 JPEG with the plate boxed>"}

Exit code 2 = the bytes are not a readable image.
"""
import base64
import json
import sys
import time

import cv2
import numpy as np

from plate_reader import annotate, read_plate_detailed


def main():
    data = sys.stdin.buffer.read()
    frame = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR) if data else None
    if frame is None:
        print(json.dumps({"error": "not a readable image (use JPG, PNG or WEBP)"}))
        return 2
    # very large photos: OCR works better (and faster) around 1600 px wide
    if frame.shape[1] > 1600:
        frame = cv2.resize(frame, (1600, int(frame.shape[0] * 1600 / frame.shape[1])), interpolation=cv2.INTER_AREA)
    t0 = time.perf_counter()
    found = read_plate_detailed(frame)
    ms = round((time.perf_counter() - t0) * 1000)
    print(json.dumps({
        "plate": found["plate"] if found else None,
        "ms": ms,
        "image": base64.b64encode(annotate(frame, found)).decode(),
    }))
    return 0


if __name__ == "__main__":
    sys.exit(main())
