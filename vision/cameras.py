"""Lists the Mac's cameras in the same order OpenCV numbers them, so we can pick
the iPhone (Continuity Camera) automatically instead of guessing an index.

OpenCV's AVFoundation backend takes AVCaptureDevice devices (video + muxed) and
sorts them by uniqueID; we do the same here. Needs pyobjc-framework-AVFoundation
(macOS only); elsewhere an empty list is returned and --camera N must be used.
"""
from __future__ import annotations


def list_cameras() -> list[dict]:
    try:
        import AVFoundation as AV
    except ImportError:
        return []
    devices = list(AV.AVCaptureDevice.devicesWithMediaType_(AV.AVMediaTypeVideo))
    try:
        devices += list(AV.AVCaptureDevice.devicesWithMediaType_(AV.AVMediaTypeMuxed))
    except Exception:
        pass
    devices.sort(key=lambda d: str(d.uniqueID()))
    out = []
    for i, d in enumerate(devices):
        continuity = bool(d.isContinuityCamera()) if hasattr(d, "isContinuityCamera") else False
        out.append({"index": i, "name": str(d.localizedName()), "model": str(d.modelID()),
                    "continuity": continuity or "iphone" in str(d.modelID()).lower()})
    return out


def pick_camera(choice: str | int | None) -> tuple[int, str]:
    """'auto' -> the iPhone (Continuity Camera) if present, else camera 0."""
    cams = list_cameras()
    if choice not in (None, "auto"):
        i = int(choice)
        name = next((c["name"] for c in cams if c["index"] == i), f"camera {i}")
        return i, name
    phone = next((c for c in cams if c["continuity"] and "desk view" not in c["name"].lower()), None)
    if phone:
        return phone["index"], f'{phone["name"]} ({phone["model"]})'
    return 0, cams[0]["name"] if cams else "camera 0"


if __name__ == "__main__":
    for c in list_cameras():
        print(f'{c["index"]}: {c["name"]}  [{c["model"]}]{"  <- iPhone" if c["continuity"] else ""}')
