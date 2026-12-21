"""Long-running vision process for the backend (one JSON request per line).

Starting Python + OpenCV + Tesseract takes ~0.5 s, so the backend keeps this
process open and sends it requests over stdin instead of starting a new one for
every photo. Every request is one JSON line, every answer is one JSON line:

    -> {"id": 1, "cmd": "analyze", "image": "<base64>", "cameraId": "cam-B2-A"}
    <- {"id": 1, "ok": true, "bays": [...], "unassigned": [...], "ms": 840, "image": "<annotated JPEG>"}

Commands
  read_plate      image                       -> plate, ms, image      (entry gate / upload)
  analyze         image [, cameraId]          -> bays, unassigned, ms, image   (space camera / upload)
  render_gate     plate [, seed]              -> image                 (simulation: gate camera)
  render_camera   cameraId, cars [, seed]     -> image                 (simulation: space camera)
  cameras                                     -> cameras
"""
from __future__ import annotations

import base64
import json
import sys
import time
import traceback

import cv2
import numpy as np

import plate_reader
import space_camera

CAMERAS = space_camera.load_cameras()


def decode(b64: str):
    try:
        data = base64.b64decode(b64.split(",", 1)[-1]) if b64 else b""
    except (ValueError, TypeError):
        data = b""
    frame = cv2.imdecode(np.frombuffer(data, np.uint8), cv2.IMREAD_COLOR) if data else None
    if frame is None:
        raise ValueError("not a readable image (use JPG, PNG or WEBP)")
    if frame.shape[1] > 1920:     # very large photos: OCR is better and faster at ~1600-1920 px
        frame = cv2.resize(frame, (1920, int(frame.shape[0] * 1920 / frame.shape[1])), interpolation=cv2.INTER_AREA)
    return frame


def jpeg(frame, quality=85) -> str:
    return base64.b64encode(cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, quality])[1].tobytes()).decode()


def handle(req: dict) -> dict:
    cmd = req.get("cmd")
    if cmd == "read_plate":
        frame = decode(req.get("image"))
        t0 = time.perf_counter()
        found = plate_reader.read_plate_detailed(frame)
        ms = round((time.perf_counter() - t0) * 1000)
        return {"plate": found["plate"] if found else None, "ms": ms,
                "image": base64.b64encode(plate_reader.annotate(frame, found)).decode()}
    if cmd == "analyze":
        frame = decode(req.get("image"))
        t0 = time.perf_counter()
        res = space_camera.analyze(frame, CAMERAS.get(req.get("cameraId") or ""))
        ms = round((time.perf_counter() - t0) * 1000)
        return {**space_camera.public(res), "ms": ms,
                "image": base64.b64encode(space_camera.annotate(frame, res)).decode()}
    if cmd == "render_gate":
        return {"image": jpeg(space_camera.render_gate(req["plate"], int(req.get("seed") or 0)))}
    if cmd == "render_camera":
        cam = CAMERAS.get(req.get("cameraId"))
        if not cam:
            raise ValueError(f"unknown camera {req.get('cameraId')}")
        return {"image": jpeg(space_camera.render_camera(cam, req.get("cars") or {}, int(req.get("seed") or 0)))}
    if cmd == "cameras":
        return {"cameras": list(CAMERAS.values())}
    if cmd == "ping":
        return {"pong": True}
    raise ValueError(f"unknown command {cmd!r}")


def main():
    print(json.dumps({"ready": True}), flush=True)
    for line in sys.stdin:
        line = line.strip()
        if not line:
            continue
        req = {}
        try:
            req = json.loads(line)
            out = {"id": req.get("id"), "ok": True, **handle(req)}
        except ValueError as e:
            out = {"id": req.get("id"), "ok": False, "error": str(e), "status": 422}
        except Exception as e:  # keep serving; the backend shows the error
            traceback.print_exc(file=sys.stderr)
            out = {"id": req.get("id"), "ok": False, "error": f"{type(e).__name__}: {e}"}
        sys.stdout.write(json.dumps(out) + "\n")
        sys.stdout.flush()


if __name__ == "__main__":
    main()
