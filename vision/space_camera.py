"""Space cameras: one camera per row of spaces reads WHICH space and WHICH plate.

The entry gate only knows who came in. The time-based matcher then guesses which
car went to which space, and that guess is only right ~68 % of the time in normal
traffic (objective O3). A space camera that sees the front of the parked cars
removes the guess: it reads the space number on the wall sign above each bay and
the plate of the car in that bay, so the backend gets "34 ABC 123 is in B2-A3".

    python space_camera.py render --camera cam-B2-A --cars '{"B2-A3": "34 ABC 123"}' --out frame.jpg
    python space_camera.py analyze frame.jpg            # prints JSON, writes frame.annotated.jpg

How a photo is analysed (works for our camera frames and for any outside photo):
 1. find the blue space signs (e.g. "B2-A3") and read them with OCR,
 2. the bay of a sign is the area below it (as wide as the gap between signs),
 3. read the plate inside each bay (same reader as the entry gate),
 4. a bay is occupied when a plate is read or the bay has many edges (a car).
If the photo has no sign (e.g. a car photo from the internet), the plate is still
read and returned as "unassigned"; the operator then picks the space by hand.
"""
from __future__ import annotations

import argparse
import json
import random
import re
import zlib
from pathlib import Path

import cv2
import numpy as np

from plate_reader import normalize_plate, read_plate_detailed

CONFIG_DIR = Path(__file__).parent / "config"
FRAME_W, FRAME_H = 1920, 720
WALL_H = 300                 # wall (signs) above, floor below
SIGN_BLUE = (150, 70, 10)    # BGR, darker than the plate's TR band
CAR_COLORS = [(40, 40, 40), (225, 225, 225), (175, 175, 180), (30, 30, 150), (150, 60, 20),
              (20, 90, 30), (60, 60, 70), (20, 20, 190), (0, 130, 210), (110, 110, 115)]
SIGN_RE = re.compile(r"([A-Z0-9][0-9])\W*([A-Z0-9][0-9]{1,2})")
SIGN_LETTER = {"8": "B", "0": "O", "1": "I", "5": "S", "2": "Z", "6": "G", "7": "T", "4": "A"}
SIGN_CONFIG = "-c tessedit_char_whitelist=ABCDEFGHIJKLMNOPRSTUVYZ0123456789-"


def parse_sign(text: str) -> str | None:
    """'B2-A3', 'B2A3', '82-A3' (8 read for B) -> 'B2-A3'; None if it is not a space code."""
    m = SIGN_RE.search(text.replace(" ", ""))
    if not m:
        return None
    level, code = m.group(1), m.group(2)
    level = SIGN_LETTER.get(level[0], level[0]) + level[1:]
    code = SIGN_LETTER.get(code[0], code[0]) + code[1:]
    return f"{level}-{code}" if level[0].isalpha() and code[0].isalpha() else None


# --- cameras -----------------------------------------------------------------------
def load_cameras(config_dir: Path = CONFIG_DIR) -> dict:
    """One space camera per zone (row) of every level, built from spaces_*.json:
    {"cam-B2-A": {"id", "level", "zone", "spaces": ["B2-A1", ...]}}"""
    cams = {}
    for f in sorted(config_dir.glob("spaces_*.json")):
        cfg = json.loads(f.read_text())
        for s in cfg["spaces"]:
            cid = f"cam-{cfg['level']}-{s['zone']}"
            cams.setdefault(cid, {"id": cid, "level": cfg["level"], "zone": s["zone"], "spaces": []})
            cams[cid]["spaces"].append(s["id"])
    return cams


def camera_for_space(space_id: str, cams: dict | None = None) -> dict | None:
    cams = cams or load_cameras()
    return next((c for c in cams.values() if space_id in c["spaces"]), None)


def bay_rects(n: int, w: int = FRAME_W, h: int = FRAME_H):
    """(x, y, w, h) of each bay in a rendered frame, left to right."""
    bw = w // n
    return [(i * bw, 0, bw, h) for i in range(n)]


# --- rendering (the "camera" of the simulation) -----------------------------------
def _seed(text: str) -> int:
    return zlib.crc32(text.encode())


def draw_plate(img, text, x, y, pw=176, ph=40):
    """Turkish plate: white, black border, blue TR band."""
    plate = np.full((110, 520, 3), 245, np.uint8)
    cv2.rectangle(plate, (0, 0), (519, 109), (0, 0, 0), 4)
    cv2.rectangle(plate, (4, 4), (52, 105), (160, 60, 0), -1)
    cv2.putText(plate, "TR", (10, 92), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (255, 255, 255), 2)
    # Hershey SIMPLEX is closer to the real (DIN-like) plate font than DUPLEX and
    # stays readable when the plate is only ~40 px high (89/90 vs 81/90 in a test)
    (tw, th), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_SIMPLEX, 1.9, 4)
    cv2.putText(plate, text, (60 + (452 - tw) // 2, 55 + th // 2), cv2.FONT_HERSHEY_SIMPLEX, 1.9,
                (15, 15, 15), 4, cv2.LINE_AA)
    img[y:y + ph, x:x + pw] = cv2.resize(plate, (pw, ph), interpolation=cv2.INTER_AREA)


def draw_car_front(img, cx, bottom, width, plate, rng):
    """Simple front view of a car standing in a bay, plate in the middle."""
    color = CAR_COLORS[rng.randrange(len(CAR_COLORS))]
    dark = tuple(max(0, c - 45) for c in color)
    h = int(width * 0.78)
    top = bottom - h
    x0, x1 = cx - width // 2, cx + width // 2
    cv2.ellipse(img, (cx, bottom + 4), (width // 2 + 14, 16), 0, 0, 360, (25, 25, 25), -1)            # shadow
    cv2.rectangle(img, (x0 + 10, bottom - 26), (x0 + 52, bottom + 8), (20, 20, 20), -1)                # wheels
    cv2.rectangle(img, (x1 - 52, bottom - 26), (x1 - 10, bottom + 8), (20, 20, 20), -1)
    cabin = np.array([[x0 + int(width * .16), top + int(h * .45)], [x0 + int(width * .28), top],
                      [x1 - int(width * .28), top], [x1 - int(width * .16), top + int(h * .45)]], np.int32)
    cv2.fillPoly(img, [cabin], color, cv2.LINE_AA)
    glass = np.array([[x0 + int(width * .21), top + int(h * .42)], [x0 + int(width * .31), top + int(h * .07)],
                      [x1 - int(width * .31), top + int(h * .07)], [x1 - int(width * .21), top + int(h * .42)]], np.int32)
    cv2.fillPoly(img, [glass], (70, 60, 50), cv2.LINE_AA)
    cv2.rectangle(img, (x0, top + int(h * .44)), (x1, bottom - 12), color, -1, cv2.LINE_AA)            # body
    cv2.rectangle(img, (x0, bottom - 22), (x1, bottom - 6), dark, -1)                                  # bumper
    for hx in (x0 + 16, x1 - 76):                                                                      # headlights
        cv2.rectangle(img, (hx, top + int(h * .52)), (hx + 60, top + int(h * .62)), (215, 240, 250), -1)
    gx0, gx1 = cx - int(width * .2), cx + int(width * .2)
    cv2.rectangle(img, (gx0, top + int(h * .53)), (gx1, top + int(h * .63)), (35, 35, 35), -1)         # grille
    pw, ph = int(width * 0.68), int(width * 0.68 * 110 / 520)
    draw_plate(img, plate, cx - pw // 2, top + int(h * .69), pw, ph)


def draw_sign(img, text, cx, y=60, w=230, h=78):
    x0 = cx - w // 2
    cv2.rectangle(img, (x0, y), (x0 + w, y + h), SIGN_BLUE, -1)
    cv2.rectangle(img, (x0 + 5, y + 5), (x0 + w - 5, y + h - 5), (250, 250, 250), 2)
    # thickness 2: with 3 Tesseract sometimes reads the bold "3" as "S" (143/144 vs 144/144)
    (tw, th), _ = cv2.getTextSize(text, cv2.FONT_HERSHEY_DUPLEX, 1.4, 2)
    cv2.putText(img, text, (cx - tw // 2, y + h // 2 + th // 2), cv2.FONT_HERSHEY_DUPLEX, 1.4,
                (255, 255, 255), 2, cv2.LINE_AA)


def render_camera(camera: dict, cars: dict, seed: int = 0, noise: float = 1.0):
    """Frame of a space camera. cars = {"B2-A3": "34 ABC 123", ...} (only parked cars)."""
    rng = random.Random(seed)
    img = np.zeros((FRAME_H, FRAME_W, 3), np.uint8)
    wall = np.linspace(70, 105, WALL_H, dtype=np.uint8)[:, None, None]
    img[:WALL_H] = np.repeat(np.repeat(wall, FRAME_W, 1), 3, 2)
    fl = np.linspace(95, 140, FRAME_H - WALL_H, dtype=np.uint8)[:, None, None]
    img[WALL_H:] = np.repeat(np.repeat(fl, FRAME_W, 1), 3, 2)
    cv2.line(img, (0, WALL_H), (FRAME_W, WALL_H), (60, 60, 60), 3)
    rects = bay_rects(len(camera["spaces"]))
    for (x, _, bw, _), sid in zip(rects, camera["spaces"]):
        # bay lines on the floor (slightly in perspective) and the space sign on the wall
        cv2.line(img, (x + 6, WALL_H + 4), (x - 30, FRAME_H), (235, 235, 235), 5)
        cv2.line(img, (x + bw - 6, WALL_H + 4), (x + bw + 30, FRAME_H), (235, 235, 235), 5)
        draw_sign(img, sid, x + bw // 2)
    for (x, _, bw, _), sid in zip(rects, camera["spaces"]):
        if cars.get(sid):
            car_rng = random.Random(_seed(sid + cars[sid]))
            draw_car_front(img, x + bw // 2 + car_rng.randint(-14, 14), FRAME_H - 70 + car_rng.randint(-10, 6),
                           int(bw * 0.86), cars[sid], car_rng)
    # camera realism: light falloff, sensor noise, slight blur
    if noise:
        shade = np.linspace(0.85, 1.0, FRAME_W // 2, dtype=np.float32)
        shade = np.concatenate([shade, shade[::-1]])[None, :, None]
        img = np.clip(img.astype(np.float32) * shade * rng.uniform(0.85, 1.05)
                      + np.random.default_rng(seed).normal(0, 4 * noise, img.shape), 0, 255).astype(np.uint8)
        img = cv2.GaussianBlur(img, (0, 0), 0.6)
    return img


def render_gate(plate: str, seed: int = 0, w: int = 960, h: int = 540):
    """Entry gate camera frame: a car in front of the barrier, seen from the front."""
    rng = random.Random(seed or _seed(plate))
    img = np.zeros((h, w, 3), np.uint8)
    img[:] = (88, 92, 96)
    img[int(h * .45):] = (120, 122, 125)                                                  # road
    cv2.rectangle(img, (0, 0), (w, 40), (40, 40, 45), -1)                                  # ceiling beam
    cv2.putText(img, "PARKFLOW  ENTRY", (24, 29), cv2.FONT_HERSHEY_SIMPLEX, 0.8, (230, 230, 230), 2, cv2.LINE_AA)
    for x in range(0, w, 90):                                                              # stripes on the kerb
        cv2.rectangle(img, (x, int(h * .45) - 8), (x + 45, int(h * .45)), (0, 200, 240), -1)
    cv2.rectangle(img, (w - 90, int(h * .2)), (w - 60, int(h * .62)), (60, 60, 60), -1)    # barrier post
    for i, x in enumerate(range(80, w - 75, 60)):                                          # barrier arm
        cv2.rectangle(img, (x, int(h * .3)), (x + 60, int(h * .3) + 16), (30, 30, 220) if i % 2 else (240, 240, 240), -1)
    draw_car_front(img, w // 2 + rng.randint(-30, 30), h - 40, int(w * 0.58), plate, rng)
    noise = np.random.default_rng(rng.randrange(1 << 30)).normal(0, 4, img.shape)
    img = np.clip(img.astype(np.float32) * rng.uniform(0.85, 1.05) + noise, 0, 255).astype(np.uint8)
    return cv2.GaussianBlur(img, (0, 0), 0.6)


# --- analysis ----------------------------------------------------------------------
def find_signs(frame) -> list[dict]:
    """Blue rectangular space signs with white text -> [{"space": "B2-A3", "box": [x,y,w,h]}]."""
    import pytesseract

    hsv = cv2.cvtColor(frame, cv2.COLOR_BGR2HSV)
    mask = cv2.inRange(hsv, (95, 120, 60), (130, 255, 255))
    mask = cv2.morphologyEx(mask, cv2.MORPH_CLOSE, cv2.getStructuringElement(cv2.MORPH_RECT, (9, 9)))
    contours, _ = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)
    H, W = frame.shape[:2]
    boxes, strips = [], []
    for c in contours:
        x, y, w, h = cv2.boundingRect(c)
        if h < 18 or w * h < 0.0008 * W * H or not 1.5 <= w / h <= 5.0:
            continue
        if cv2.contourArea(c) < 0.6 * w * h:          # must be a filled rectangle
            continue
        crop = cv2.cvtColor(frame[y:y + h, x:x + w], cv2.COLOR_BGR2GRAY)
        crop = cv2.resize(crop, (int(w * 90 / h), 90), interpolation=cv2.INTER_CUBIC)
        m = int(crop.shape[0] * 0.12)                 # drop the white frame line of the sign
        crop = crop[m:-m, m:-m]
        bw = cv2.threshold(crop, 0, 255, cv2.THRESH_BINARY_INV + cv2.THRESH_OTSU)[1]  # white text -> black
        boxes.append([x, y, w, h])
        strips.append(bw)
    if not boxes:
        return []
    # One Tesseract call for all signs (one call per sign costs ~0.15 s each):
    # stack the strips with white gaps and give every word back to its strip by y.
    width = max(st.shape[1] for st in strips) + 40
    rows, bands, y = [], [], 0
    for st in strips:
        row = cv2.copyMakeBorder(st, 30, 30, 20, width - st.shape[1] - 20, cv2.BORDER_CONSTANT, value=255)
        rows.append(row)
        bands.append((y, y + row.shape[0]))
        y += row.shape[0]
    data = pytesseract.image_to_data(np.vstack(rows), output_type=pytesseract.Output.DICT, config=f"--psm 6 {SIGN_CONFIG}")
    texts = [""] * len(strips)
    for word, top, hgt in zip(data["text"], data["top"], data["height"]):
        if word.strip():
            cy = top + hgt / 2
            k = next((i for i, (a, b) in enumerate(bands) if a <= cy < b), None)
            if k is not None:
                texts[k] += word.strip()
    signs = []
    for box, text, strip in zip(boxes, texts, strips):
        space = parse_sign(text)
        if not space:   # the batch call sometimes drops a line: read this sign alone
            alone = cv2.copyMakeBorder(strip, 15, 15, 15, 15, cv2.BORDER_CONSTANT, value=255)
            text = pytesseract.image_to_string(alone, config=f"--psm 7 {SIGN_CONFIG}").strip()
            space = parse_sign(text)
        if space:
            signs.append({"space": space, "box": box, "raw": text})
    return sorted(signs, key=lambda s: s["box"][0])


def find_floor_marks(frame):
    """Read aligned pairs of white painted characters, e.g. A3, without assuming a level."""
    import pytesseract

    height, width = frame.shape[:2]
    gray = cv2.cvtColor(frame, cv2.COLOR_BGR2GRAY)
    mask = cv2.threshold(gray, 160, 255, cv2.THRESH_BINARY)[1]
    contours = cv2.findContours(mask, cv2.RETR_EXTERNAL, cv2.CHAIN_APPROX_SIMPLE)[0]
    chars = sorted((x, y, w, h) for x, y, w, h in map(cv2.boundingRect, contours)
                   if 12 <= h <= height * .1 and .35 < w / h < 1.7)
    pairs = []
    for i, (x, y, w, h) in enumerate(chars):
        for j in range(i + 1, len(chars)):
            u, v, a, b = chars[j]
            if u > x + w + .7 * h:
                break
            if (abs(y-v) < .2*h and abs(h-b) < .25*h and u-x-w > -.3*h
                    and 1.1 < (u+a-x)/h < 3.5):
                pairs.append((x, min(y, v), u+a-x, max(y+h, v+b)-min(y, v)))
    if not 3 <= len(pairs) <= 100:
        return []
    row = max(([p for p in pairs if abs(p[1]-y) < h*.65 and abs(p[3]-h) < h*.3]
               for _, y, _, h in pairs), key=len)
    if not 3 <= len(row) <= 20:
        return []
    def make_strip(box, correction):
        x, y, w, h = box
        patch = mask[y-3:y+h+3, x-5:x+w+5]
        # Outer bays lean away from the centre in an overhead perspective.
        slope = correction * (x + w/2 - width/2) / height
        matrix = np.float32([[1, -slope, slope*(h/2+3)], [0, 1, 0]])
        straight = cv2.warpAffine(patch, matrix, patch.shape[::-1])
        strip = cv2.resize(255-straight, (140, 92))
        return cv2.copyMakeBorder(strip, 20, 20, 20, 20, cv2.BORDER_CONSTANT, value=255)

    boxes = [[x, y, w, h] for x, y, w, h in row
             if x >= 5 and y >= 3 and x+w+5 <= width and y+h+3 <= height]
    strips = [make_strip(box, .65) for box in boxes]
    if len(strips) < 3:
        return []
    data = pytesseract.image_to_data(np.vstack(strips), output_type=pytesseract.Output.DICT,
                                    config=f"--psm 6 {SIGN_CONFIG}")
    texts = [""] * len(strips)
    for word, top, h in zip(data["text"], data["top"], data["height"]):
        texts[(top + h//2) // strips[0].shape[0]] += word.strip()
    if sum(bool(re.fullmatch(r"[A-Z][1-9]", t)) for t in texts) >= 2:
        for i, code in enumerate(texts):
            if not re.fullmatch(r"[A-Z][1-9]", code):
                texts[i] = pytesseract.image_to_string(make_strip(boxes[i], .6),
                                                       config=f"--psm 7 {SIGN_CONFIG}").strip()
    marks = [{"space": code, "box": box} for code, box in zip(texts, boxes)
             if re.fullmatch(r"[A-Z][1-9]", code)]
    # Require a consistent sequence. Never fill missing codes from their neighbours.
    if len(marks) < 3 or len({m["space"][0] for m in marks}) != 1:
        return []
    numbers = np.array([int(m["space"][1]) for m in marks])
    centers = np.array([m["box"][0] + m["box"][2]/2 for m in marks])
    steps = np.diff(numbers)
    if not (np.all(steps > 0) or np.all(steps < 0)):
        return []
    pitches = np.diff(centers) / abs(steps)
    pitch = float(np.median(pitches))
    if pitch < np.median([m["box"][2] for m in marks]) or max(abs(pitches-pitch)) > .3*pitch:
        return []
    for mark in marks:
        mark["pitch"] = pitch
    return marks


def _analyze_floor(frame, marks, camera):
    """Only a read plate is evidence for a parking update on an uncalibrated floor."""
    height, width = frame.shape[:2]
    bays, pending = [], []
    for mark in marks:
        x, y, w, h = mark["box"]
        center, pitch = x + w/2, mark["pitch"]
        left, right = max(0, int(center-.48*pitch)), min(width, int(center+.48*pitch))
        top, bottom = y+h, min(height, int(y+h+1.6*pitch))
        if bottom <= top:
            continue
        found = read_plate_detailed(frame[top:bottom, left:right])
        if not found:
            continue
        box = [[px+left, py+top] for px, py in found["box"]]
        plate = {"plate": found["plate"], "plateBox": box}
        code = mark["space"]
        matches = [s for s in camera["spaces"] if s.endswith("-"+code)] if camera else []
        if len(matches) == 1:
            bays.append({**plate, "space": matches[0], "status": "occupied", "confidence": .95,
                         "rect": [left, top, right-left, bottom-top]})
        else:
            pending.append({**plate, "spaceCode": code})
    if not bays and not pending:
        found = read_plate_detailed(frame)
        if found:
            pending.append({"plate": found["plate"], "plateBox": found["box"]})
    return {"bays": bays, "unassigned": pending, "signs": len(marks), "floorMarks": marks}


def _bays_from_signs(signs, frame_shape):
    H, W = frame_shape[:2]
    centers = [s["box"][0] + s["box"][2] / 2 for s in signs]
    gaps = np.diff(centers) if len(centers) > 1 else []
    bay_w = float(np.median(gaps)) if len(gaps) else min(W, signs[0]["box"][2] * 1.45) if signs else W
    bays = []
    for s, cx in zip(signs, centers):
        x0 = int(max(0, cx - bay_w / 2)); x1 = int(min(W, cx + bay_w / 2))
        y0 = int(s["box"][1] + s["box"][3])
        bays.append({"space": s["space"], "rect": [x0, y0, x1 - x0, H - y0], "sign": s["box"]})
    return bays


def _looks_occupied(crop) -> tuple[bool, float]:
    """No plate read: decide by edges in the middle of the bay (a car has many)."""
    h, w = crop.shape[:2]
    mid = crop[int(h * 0.15):, int(w * 0.18):int(w * 0.82)]
    if mid.size == 0:
        return False, 0.5
    gray = cv2.GaussianBlur(cv2.cvtColor(cv2.resize(mid, (128, 128)), cv2.COLOR_BGR2GRAY), (5, 5), 0)
    density = float((cv2.Canny(gray, 40, 120) > 0).mean())
    thr = 0.04
    return density > thr, round(min(0.99, 0.5 + abs(density - thr) / (2 * thr)), 2)


def analyze(frame, camera: dict | None = None) -> dict:
    """Which space is occupied by which plate.

    Returns {"bays": [{"space", "status", "plate", "confidence", "rect", "plateBox"}],
             "unassigned": [{"plate", "plateBox"}],   # plate read but no space sign around it
             "signs": n}"""
    signs = find_signs(frame)
    if not signs:
        marks = find_floor_marks(frame)
        if marks:
            return _analyze_floor(frame, marks, camera)
    if signs:
        bays = _bays_from_signs(signs, frame.shape)
        if camera:   # known camera: a sign that could not be read -> its bay from the layout
            H, W = frame.shape[:2]
            seen = {b["space"] for b in bays}
            for (x, _, bw, _), sid in zip(bay_rects(len(camera["spaces"])), camera["spaces"]):
                if sid not in seen:
                    y0 = int(WALL_H * H / FRAME_H)
                    bays.append({"space": sid, "rect": [int(x * W / FRAME_W), y0, int(bw * W / FRAME_W), H - y0], "sign": None})
            bays.sort(key=lambda b: b["rect"][0])
    elif camera:   # known camera, signs not readable (dirty, dark): use the configured layout
        H, W = frame.shape[:2]
        bays = [{"space": sid, "rect": [int(x * W / FRAME_W), int(WALL_H * H / FRAME_H), int(bw * W / FRAME_W),
                                         H - int(WALL_H * H / FRAME_H)], "sign": None}
                for (x, _, bw, _), sid in zip(bay_rects(len(camera["spaces"])), camera["spaces"])]
    else:
        bays = []
    out, unassigned = [], []
    for b in bays:
        x, y, w, h = b["rect"]
        crop = frame[y:y + h, x:x + w]
        occ, conf = _looks_occupied(crop)
        # clearly empty floor: skip OCR (it is the slow part, ~0.2 s per bay)
        found = read_plate_detailed(crop) if crop.size and (occ or conf < 0.8) else None
        if found:
            box = [[px + x, py + y] for px, py in found["box"]]
            out.append({**b, "status": "occupied", "plate": found["plate"], "confidence": 0.95, "plateBox": box})
        else:
            out.append({**b, "status": "occupied" if occ else "free", "plate": None, "confidence": conf, "plateBox": None})
    if not bays:   # an outside photo without signs: still read the plate
        found = read_plate_detailed(frame)
        if found:
            unassigned.append({"plate": found["plate"], "plateBox": found["box"]})
    return {"bays": out, "unassigned": unassigned, "signs": len(signs)}


def annotate(frame, result: dict, max_width: int = 1280, quality: int = 82) -> bytes:
    """JPEG for the operator panel: bay boxes (red occupied / green free), space, plate."""
    img = frame.copy()
    thick = max(2, img.shape[1] // 500)
    scale = max(0.6, img.shape[1] / 1600)
    for mark in result.get("floorMarks", []):
        x, y, w, h = mark["box"]
        cv2.rectangle(img, (x-4, y-4), (x+w+4, y+h+4), (255, 210, 40), thick)
        cv2.putText(img, mark["space"], (x, y-10), cv2.FONT_HERSHEY_SIMPLEX, scale,
                    (255, 210, 40), thick, cv2.LINE_AA)
    for b in result["bays"]:
        x, y, w, h = b["rect"]
        color = (60, 60, 230) if b["status"] == "occupied" else (60, 190, 60)
        cv2.rectangle(img, (x + 4, y + 4), (x + w - 4, y + h - 4), color, thick)
        label = f"{b['space']}  {b['plate'] or ('FREE' if b['status'] == 'free' else 'CAR ?')}"
        (tw, th), _ = cv2.getTextSize(label, cv2.FONT_HERSHEY_SIMPLEX, scale, thick)
        cv2.rectangle(img, (x + 4, y + 4), (x + 16 + tw, y + 16 + th), color, -1)
        cv2.putText(img, label, (x + 10, y + 10 + th), cv2.FONT_HERSHEY_SIMPLEX, scale, (255, 255, 255), thick, cv2.LINE_AA)
        if b["plateBox"]:
            cv2.polylines(img, [np.array(b["plateBox"], np.int32)], True, (40, 220, 60), thick)
    for u in result["unassigned"]:
        box = np.array(u["plateBox"], np.int32)
        cv2.polylines(img, [box], True, (0, 200, 255), thick + 1)
        x, y = int(box[:, 0].min()), int(box[:, 1].min())
        cv2.putText(img, f"{u['plate']}  ({u.get('spaceCode', 'space?')})", (x, max(20, y - 10)), cv2.FONT_HERSHEY_SIMPLEX, scale,
                    (0, 200, 255), thick, cv2.LINE_AA)
    if img.shape[1] > max_width:
        img = cv2.resize(img, (max_width, int(img.shape[0] * max_width / img.shape[1])), interpolation=cv2.INTER_AREA)
    return cv2.imencode(".jpg", img, [cv2.IMWRITE_JPEG_QUALITY, quality])[1].tobytes()


def public(result: dict) -> dict:
    """JSON-safe result (no numpy types, no internal fields)."""
    return {
        "bays": [{"space": b["space"], "status": b["status"], "plate": b["plate"], "confidence": b["confidence"], "signRead": bool(b.get("sign"))}
                 for b in result["bays"]],
        "unassigned": [{k: u[k] for k in ("plate", "spaceCode") if k in u} for u in result["unassigned"]],
        "floorCodes": [m["space"] for m in result.get("floorMarks", [])],
        "signs": result["signs"],
    }


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    sub = ap.add_subparsers(dest="cmd", required=True)
    r = sub.add_parser("render"); r.add_argument("--camera", default="cam-B2-A")
    r.add_argument("--cars", default='{"B2-A3": "34 ABC 123"}'); r.add_argument("--out", default="space_frame.jpg")
    r.add_argument("--seed", type=int, default=0)
    a_ = sub.add_parser("analyze"); a_.add_argument("image")
    a = ap.parse_args()
    if a.cmd == "render":
        cam = load_cameras()[a.camera]
        cv2.imwrite(a.out, render_camera(cam, json.loads(a.cars), seed=a.seed))
        print(f"wrote {a.out}")
    else:
        frame = cv2.imread(a.image)
        res = analyze(frame)
        Path(a.image).with_suffix(".annotated.jpg").write_bytes(annotate(frame, res))
        print(json.dumps(public(res), indent=2))
