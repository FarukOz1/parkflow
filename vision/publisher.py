"""Sends vision events to the backend as small JSON messages (report §4.1).

Only status *changes* are sent, never frames (WP5 Plan B). Uses only the
standard library so the simulator runs without installing anything.
"""
from __future__ import annotations

import base64
import json
import os
import time
import urllib.error
import urllib.request


class Publisher:
    def __init__(self, base_url: str | None = None, device_key: str | None = None):
        self.base_url = (base_url or os.environ.get("PARKFLOW_API", "http://localhost:3000/api")).rstrip("/")
        self.device_key = device_key or os.environ.get("DEVICE_KEY", "dev-device-key")

    def _post(self, path: str, body: dict, timeout: int = 5) -> dict:
        req = urllib.request.Request(
            f"{self.base_url}{path}",
            data=json.dumps(body).encode(),
            headers={"content-type": "application/json", "x-device-key": self.device_key},
            method="POST",
        )
        try:
            with urllib.request.urlopen(req, timeout=timeout) as r:
                raw = r.read()
                return json.loads(raw) if raw else {}
        except urllib.error.HTTPError as e:
            return {"error": e.code, "body": e.read().decode(errors="replace")}

    def entry(self, plate: str, detected_at_ms: int | None = None,
              image_jpeg: bytes | None = None, ms: float | None = None) -> dict:
        """image_jpeg: small annotated snapshot for the operator panel (kept in memory only)."""
        body = {"plate": plate, "detectedAt": detected_at_ms or now_ms()}
        if image_jpeg:
            body["image"] = base64.b64encode(image_jpeg).decode()
        if ms is not None:
            body["ms"] = round(ms)
        return self._post("/events/entry", body)

    def row_frame(self, camera_id: str, jpeg: bytes, captured_at: int) -> dict:
        return self._post("/events/row-frame", {
            "cameraId": camera_id, "capturedAt": captured_at,
            "image": base64.b64encode(jpeg).decode(),
        }, timeout=35)

    def gate_frame(self, image_jpeg: bytes) -> dict:
        """Live preview of the gate camera for the operator panel (only the newest is kept)."""
        return self._post("/events/gate-frame", {"image": base64.b64encode(image_jpeg).decode()})

    def occupancy(self, space_id: str, status: str, confidence: float | None = None,
                  detected_at_ms: int | None = None) -> dict:
        return self._post("/events/occupancy", {
            "spaceId": space_id, "status": status, "confidence": confidence,
            "detectedAt": detected_at_ms or now_ms(),
        })


def now_ms() -> int:
    return int(time.time() * 1000)
