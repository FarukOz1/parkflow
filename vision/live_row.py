"""Send the latest image of a configured parking row to ParkFlow."""
import argparse
import os
import time
from pathlib import Path
from threading import Event, Thread

import cv2

from publisher import Publisher, now_ms
from space_camera import load_cameras


def capture(source, stop, latest):
    """Keep decoding during OCR. Reconnect a dropped stream without replaying old frames."""
    while not stop.is_set():
        if isinstance(source, str):
            cap = cv2.VideoCapture(source, cv2.CAP_FFMPEG, [
                cv2.CAP_PROP_OPEN_TIMEOUT_MSEC, 5000, cv2.CAP_PROP_READ_TIMEOUT_MSEC, 5000])
        else:
            cap = cv2.VideoCapture(source)
        try:
            while not stop.is_set():
                ok, frame = cap.read()
                if not ok:
                    break
                latest[0] = (now_ms(), frame)
        finally:
            cap.release()
        latest[0] = None
        if not stop.is_set():
            print("Camera disconnected. Retrying in 3 seconds.", flush=True)
            stop.wait(3)


def send(publisher, camera_id, frame, timestamp):
    h, w = frame.shape[:2]
    if w > 1920:
        frame = cv2.resize(frame, (1920, round(h * 1920 / w)), interpolation=cv2.INTER_AREA)
    ok, jpeg = cv2.imencode(".jpg", frame, [cv2.IMWRITE_JPEG_QUALITY, 92])
    if not ok:
        raise ValueError("Cannot encode camera frame")
    result = publisher.row_frame(camera_id, jpeg.tobytes(), timestamp)
    if "error" in result:
        raise RuntimeError(f"Frame rejected: HTTP {result['error']}")
    print(camera_id, result["ms"], "ms", [
        (b["space"], b["applied"]["status"]) for b in result["bays"]
    ], flush=True)


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--row", required=True, choices=sorted(load_cameras()))
    parser.add_argument("--site", required=True, choices=["mall", "metro"])
    parser.add_argument("--server", default="http://localhost:3000")
    src = parser.add_mutually_exclusive_group(required=True)
    src.add_argument("--camera", type=int)
    src.add_argument("--stream", action="store_true", help="Read PARKFLOW_STREAM_URL (RTSP or HTTP)")
    src.add_argument("--video", type=Path, help="Process a recording in sequence")
    args = parser.parse_args()
    publisher = Publisher(f"{args.server.rstrip('/')}/sites/{args.site}/api")
    if args.video:
        video = cv2.VideoCapture(str(args.video))
        try:
            if not video.isOpened():
                parser.error("Cannot read video")
            while True:
                ok, frame = video.read()
                if not ok:
                    break
                send(publisher, args.row, frame, now_ms())
        finally:
            video.release()
        return

    source = os.environ.get("PARKFLOW_STREAM_URL") if args.stream else args.camera
    if args.stream and not (source or "").startswith(("rtsp://", "http://", "https://")):
        parser.error("Set PARKFLOW_STREAM_URL to an RTSP or HTTP camera stream")
    stop = Event()
    latest = [None]
    worker = Thread(target=capture, args=(source, stop, latest), daemon=True)
    worker.start()
    last = 0
    try:
        while worker.is_alive():
            sample = latest[0]
            if sample is None or sample[0] <= last or now_ms() - sample[0] > 3000:
                time.sleep(.05)
                continue
            last, frame = sample
            try:
                send(publisher, args.row, frame, last)
            except (OSError, RuntimeError, ValueError) as error:
                print(error, flush=True)
                time.sleep(2)
            time.sleep(.25)
    except KeyboardInterrupt:
        pass
    finally:
        stop.set()
        worker.join(timeout=6)


if __name__ == "__main__":
    main()
