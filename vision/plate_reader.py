"""Licence plate reading at the entry gate (report §3.4, §4.2, objective O2).

Pipeline: frame -> plate region -> OCR -> normalise/validate (Turkish format)
-> majority vote over several frames (WP3 Plan B) -> one entry event.

The pure-Python parts (normalize_plate, PlateVoter) have no OpenCV dependency so
they can be unit-tested anywhere. OCR is imported lazily; the engine is still
"to be confirmed" in the report, Tesseract is used here as the first candidate.
"""
from __future__ import annotations

import re
from collections import Counter

TR_PLATE = re.compile(r"^(0[1-9]|[1-7][0-9]|8[01])([A-Z]{1,3})(\d{2,4})$")
# The first two characters of a Turkish plate are always digits, so letters that
# OCR commonly confuses with digits are corrected there.
TO_DIGIT = {"O": "0", "I": "1", "S": "5", "B": "8", "Z": "2", "G": "6", "T": "7"}
TO_LETTER = {"0": "O", "1": "I", "5": "S", "8": "B", "2": "Z", "6": "G", "7": "T"}


def normalize_plate(raw: str | None) -> str | None:
    """'34abc123' -> '34 ABC 123'; returns None if it is not a valid Turkish plate."""
    if not raw:
        return None
    text = re.sub(r"[^A-Z0-9]", "", raw.upper())
    head = "".join(TO_DIGIT.get(c, c) for c in text[:2])
    text = head + text[2:]
    match = TR_PLATE.match(text)
    if not match:
        match = _fix_by_position(text)
    if not match:
        return None  # rejected, wait for a better frame
    return " ".join(match.groups())


def _fix_by_position(text: str):
    """Try letters->digits in the last 2-4 positions and digits->letters in the
    middle, preferring the fewest changes. Only used when the raw text is invalid."""
    best = None
    for k in (2, 3, 4):
        if len(text) - 2 - k < 1:
            continue
        mid, tail = text[2:-k], text[-k:]
        fixed_mid = "".join(TO_LETTER.get(c, c) for c in mid)
        fixed_tail = "".join(TO_DIGIT.get(c, c) for c in tail)
        cand = text[:2] + fixed_mid + fixed_tail
        m = TR_PLATE.match(cand)
        if m:
            changes = sum(a != b for a, b in zip(cand, text))
            if best is None or changes < best[0]:
                best = (changes, m)
    return best[1] if best else None


class PlateVoter:
    """Collects readings of the same vehicle and returns the majority plate.

    A vehicle is in front of the gate camera for a short time; we read several
    frames and only publish once `min_votes` readings agree.
    """

    def __init__(self, min_votes: int = 3, max_readings: int = 10):
        self.min_votes = min_votes
        self.max_readings = max_readings
        self.readings: list[str] = []

    def add(self, raw: str | None) -> str | None:
        plate = normalize_plate(raw)
        if plate:
            self.readings.append(plate)
            self.readings = self.readings[-self.max_readings:]
        if not self.readings:
            return None
        best, votes = Counter(self.readings).most_common(1)[0]
        # enough agreeing readings AND a clear majority (>= 60 %): if the frames
        # keep disagreeing (bad angle, glare) nothing is published
        if votes >= self.min_votes and votes >= 0.6 * len(self.readings):
            return best
        return None

    def reset(self) -> None:
        self.readings.clear()


def _candidates(gray):
    """Plate-like regions: bright, wide rectangles (Turkish plates are ~4.7:1)."""
    import cv2

    h, w = gray.shape
    found = []
    # 1) bright regions (white plate background)
    _, bright = cv2.threshold(gray, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)
    bright = cv2.morphologyEx(bright, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (15, 5)))
    # 2) edge contours
    edges = cv2.dilate(cv2.Canny(cv2.bilateralFilter(gray, 11, 17, 17), 30, 200), None)
    for mask in (bright, edges):
        contours, _ = cv2.findContours(mask, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)
        for c in sorted(contours, key=cv2.contourArea, reverse=True)[:15]:
            rect = cv2.minAreaRect(c)
            (cx, cy), (rw, rh), angle = rect
            if rw < rh:
                rw, rh, angle = rh, rw, angle + 90
            if rh < 12 or rw * rh < 0.005 * w * h or not 2.5 <= rw / rh <= 7.0:
                continue
            found.append(((cx, cy), (rw, rh), angle))
    # most plate-like first: a Turkish plate is ~4.7:1; a box that only covers
    # part of the plate (more square) would otherwise be read first
    return sorted(found, key=lambda r: abs(r[1][0] / r[1][1] - 4.7))


def _blue_band_end(frame, rect):
    """Share of the box width covered by the blue TR band on the left, or None if
    the box has no blue band inside (it then only covers the white part)."""
    import cv2
    import numpy as np

    (cx, cy), (rw, rh), angle = rect
    if angle > 45:
        angle -= 90
    elif angle < -45:
        angle += 90
    m = cv2.getRotationMatrix2D((cx, cy), angle, 1.0)
    rot = cv2.warpAffine(frame, m, frame.shape[1::-1], borderMode=cv2.BORDER_REPLICATE)
    x0, y0 = int(cx - rw / 2), int(cy - rh / 2)
    crop = rot[max(0, y0):y0 + int(rh), max(0, x0):x0 + int(rw)]
    if crop.size == 0:
        return None
    hsv = cv2.cvtColor(crop, cv2.COLOR_BGR2HSV)
    blue = ((hsv[..., 0] > 95) & (hsv[..., 0] < 135) & (hsv[..., 1] > 80) & (hsv[..., 2] > 40)).mean(axis=0)
    left = blue[: int(len(blue) * 0.3)]
    cols = np.where(left > 0.35)[0]
    if len(cols) == 0 or cols.min() > 0.05 * len(blue):
        return None
    return (cols.max() + 1) / len(blue)


def _rectify(gray, rect, out_h=80, band=0.11):
    """Rotate/crop the plate to a straight strip, drop the blue TR band, binarise.

    `band` is the share of the width cut on the left for the blue TR band. The
    region found is sometimes only the white part (band already outside), so a
    fixed cut can eat the first digit on a tilted plate; read_plate_detailed
    therefore tries several cuts and votes."""
    import cv2
    import numpy as np

    (cx, cy), (rw, rh), angle = rect
    if angle > 45:
        angle -= 90
    elif angle < -45:
        angle += 90
    m = cv2.getRotationMatrix2D((cx, cy), angle, 1.0)
    rot = cv2.warpAffine(gray, m, gray.shape[::-1], flags=cv2.INTER_CUBIC, borderMode=cv2.BORDER_REPLICATE)
    # a little margin on top/bottom: a tilted or screen-shown plate is not a
    # perfect rectangle and the characters would touch the edge (a margin on the
    # right was tried too: it adds a phantom last digit, 95 % -> 94.5 %)
    rw_pad, rh_pad = rw, rh * 1.08
    x0, y0 = int(cx - rw / 2), int(cy - rh_pad / 2)
    crop = rot[max(0, y0):y0 + int(rh_pad), max(0, x0):x0 + int(rw_pad)]
    if crop.size == 0:
        return None
    crop = crop[:, int(crop.shape[1] * band):]                  # TR band on the left
    crop = cv2.resize(crop, (int(crop.shape[1] * out_h / crop.shape[0]), out_h), interpolation=cv2.INTER_CUBIC)
    crop = cv2.threshold(crop, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[1]
    return cv2.copyMakeBorder(crop, 12, 12, 12, 12, cv2.BORDER_CONSTANT, value=255)


def _read_banded_plate(frame, gray, config):
    """Find white panels beside a TR band, even when the car body hides the plate outline."""
    import cv2
    import pytesseract

    # Look for a narrow blue band immediately left of a bright text panel.
    # This avoids sending every small rectangle in a wide scene to OCR.
    blue = cv2.inRange(cv2.cvtColor(frame, cv2.COLOR_BGR2HSV), (95, 80, 40), (135, 255, 255))
    panels = []
    for threshold in (185, 160):
        mask = cv2.threshold(gray, threshold, 255, cv2.THRESH_BINARY)[1]
        for contour in cv2.findContours(mask, cv2.RETR_LIST, cv2.CHAIN_APPROX_SIMPLE)[0]:
            x, y, w, h = cv2.boundingRect(contour)
            if not (12 <= h and 3 <= w / h <= 6 and w >= 48):
                continue
            left = max(0, x - round(w * 0.13))
            band = blue[y:y+h, left:x]
            if band.size and cv2.countNonZero(band) > 0.45 * band.size:
                panels.append((x, y, w, h, left))
    for x, y, w, h, left in sorted(panels, key=lambda p: -p[2])[:4]:
        crop = cv2.resize(gray[y:y+h, x:x+w], (round(w * 80 / h), 80), interpolation=cv2.INTER_CUBIC)
        binary = cv2.threshold(crop, 0, 255, cv2.THRESH_BINARY + cv2.THRESH_OTSU)[1]
        reads = []
        for patch in (crop, binary):
            strip = cv2.copyMakeBorder(patch, 12, 12, 12, 12, cv2.BORDER_CONSTANT, value=255)
            raw = pytesseract.image_to_string(strip, config=config).strip()
            reads.append(normalize_plate(raw))
        if reads[0] and reads[0] == reads[1]:
            box = [[left, y], [x+w, y], [x+w, y+h], [left, y+h]]
            return {"plate": reads[0], "box": box, "raw_text": raw, "strip": strip, "votes": 2}
    return None


def read_plate_detailed(frame) -> dict | None:
    """Like read_plate, but also returns where the plate is:
    {"plate": "34 ABC 123", "box": [[x, y], ... 4 corners]} or None."""
    import cv2
    import pytesseract

    if frame is None:
        return None
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    config = "--psm 7 -c tessedit_char_whitelist=ABCDEFGHIJKLMNOPRSTUVYZ0123456789"
    banded = _read_banded_plate(frame, gray, config)
    if banded:
        return banded
    for rect in _candidates(gray):
        # Read the same plate with 3 different left cuts and take the majority.
        # Two cuts usually agree; a single cut that lost a character (e.g. the
        # "3" of "34") is outvoted instead of being published.
        reads = []
        blue = _blue_band_end(frame, rect)
        if blue is not None:   # band found inside the box: cut right after it
            main, extra = (blue + 0.01, blue + 0.03, 0.11), (blue + 0.05,)
        else:                  # box is the white part only (or no colour info)
            main, extra = (0.06, 0.0, 0.11), (0.03, 0.09)
        for i, band in enumerate(main + extra):
            if i == len(main) and _has_majority(reads):
                break  # the 3 main cuts already agree, skip the extra ones
            strip = _rectify(gray, rect, band=band)
            if strip is None:
                continue
            text = pytesseract.image_to_string(strip, config=config)
            reads.append((normalize_plate(text), text.strip(), strip))
            valid = [r[0] for r in reads if r[0]]
            if len(valid) == 2 and valid[0] == valid[1]:
                break  # two cuts agree, no need for the third
        best = _pick(reads)
        if best:
            plate, raw, strip, votes = best
            box = cv2.boxPoints(rect).round().astype(int).tolist()
            # "strip" = the straightened black/white image Tesseract actually read
            return {"plate": plate, "box": box, "raw_text": raw, "strip": strip, "votes": votes}
    return None


def _has_majority(reads):
    valid = [r[0] for r in reads if r[0]]
    return bool(valid) and Counter(valid).most_common(1)[0][1] >= 2


def _pick(reads):
    """Combine the readings of the different cuts.

    Readings with the most common length are lined up and voted character by
    character (ties go to the earlier, more reliable cut), so "34GG2259" +
    "34GG2253" + "4GG2259" gives "34 GG 2259". Returns (plate, raw, strip, votes)
    where votes = how many cuts support that length."""
    valid = [r for r in reads if r[0]]
    if not valid:
        return None
    compact = [r[0].replace(" ", "") for r in valid]
    length = Counter(len(c) for c in compact).most_common(1)[0][0]
    group = [(c, r) for c, r in zip(compact, valid) if len(c) == length]
    chars = []
    for i in range(length):
        column = [c[i] for c, _ in group]
        top = Counter(column).most_common()
        best = max(n for _, n in top)
        chars.append(next(ch for ch in column if column.count(ch) == best))  # first cut wins ties
    plate = normalize_plate("".join(chars)) or group[0][1][0]
    _, raw, strip = next((r for c, r in group if r[0] == plate), group[0][1])
    return plate, raw, strip, len(group)


def read_plate(frame) -> str | None:
    """OpenCV + Tesseract plate reader for the entry gate. Returns a normalised
    plate ("34 ABC 123") or None. Swap for a YOLO + LPRNet model later (§3.4)."""
    found = read_plate_detailed(frame)
    return found["plate"] if found else None


def annotate(frame, found: dict | None, max_width: int = 800, quality: int = 80) -> bytes:
    """JPEG snapshot for the operator panel: green box + plate text, downscaled."""
    import cv2
    import numpy as np

    img = frame.copy()
    if found:
        box = np.array(found["box"], np.int32)
        thick = max(2, img.shape[1] // 300)
        cv2.polylines(img, [box], True, (40, 200, 60), thick)
        x, y = int(box[:, 0].min()), int(box[:, 1].min())
        scale = max(0.7, img.shape[1] / 900)
        (tw, th), _ = cv2.getTextSize(found["plate"], cv2.FONT_HERSHEY_SIMPLEX, scale, thick)
        y0 = max(th + 12, y - 8)
        cv2.rectangle(img, (x, y0 - th - 10), (x + tw + 12, y0 + 4), (40, 200, 60), -1)
        cv2.putText(img, found["plate"], (x + 6, y0 - 4), cv2.FONT_HERSHEY_SIMPLEX, scale, (255, 255, 255), thick)
    if img.shape[1] > max_width:
        img = cv2.resize(img, (max_width, int(img.shape[0] * max_width / img.shape[1])), interpolation=cv2.INTER_AREA)
    return cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, quality])[1].tobytes()


# kept for backwards compatibility with the first prototype
read_plate_text = read_plate
