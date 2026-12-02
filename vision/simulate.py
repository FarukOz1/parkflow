"""Scripted car park simulation (report §1.4, WP6 Plan B, Table 5.3.1).

Plays the events that the cameras would produce, so the backend and the mobile
app can be developed and demonstrated without real cameras.

    python simulate.py park            # demo car enters and parks at B2-A3
    python simulate.py park --plate "06 TST 42" --space B2-A4
    python simulate.py leave           # demo car leaves B2-A3
    python simulate.py simultaneous    # two cars enter together -> UNCONFIRMED
    python simulate.py traffic         # random cars park / leave for a while
"""
from __future__ import annotations

import argparse
import random
import time

from publisher import Publisher, now_ms

DEMO_PLATE = "34 ABC 123"   # belongs to the demo user (demo@parkflow.app)
B2_DRIVE_S = 70             # expected gate -> B2 driving time, from spaces_B2.json


def park(p: Publisher, space="B2-A3", plate=DEMO_PLATE):
    t_entry = now_ms() - B2_DRIVE_S * 1000  # pretend the car entered 70 s ago
    print("entry     ", p.entry(plate, t_entry))
    print("occupancy ", p.occupancy(space, "occupied", 0.93))


def leave(p: Publisher, space="B2-A3"):
    print("free      ", p.occupancy(space, "free", 0.91))


def simultaneous(p: Publisher):
    t = now_ms() - B2_DRIVE_S * 1000
    print("entry 1   ", p.entry(DEMO_PLATE, t))
    print("entry 2   ", p.entry("06 KL 4821", t + 4000))
    print("occupancy ", p.occupancy("B2-B2", "occupied", 0.88))


def traffic(p: Publisher, seconds: int):
    rng = random.Random(42)
    spaces = [f"B{lv}-{z}{i}" for lv in (1, 2) for z in "AB" for i in range(1, 7)]
    end = time.time() + seconds
    while time.time() < end:
        space = rng.choice(spaces)
        status = rng.choice(["free", "occupied"])
        print(space, status, p.occupancy(space, status, round(rng.uniform(0.8, 0.99), 2)))
        time.sleep(2)


if __name__ == "__main__":
    ap = argparse.ArgumentParser()
    ap.add_argument("scenario", choices=["park", "leave", "simultaneous", "traffic"])
    ap.add_argument("--seconds", type=int, default=60)
    ap.add_argument("--plate", default=DEMO_PLATE)
    ap.add_argument("--space", default="B2-A3")
    a = ap.parse_args()
    pub = Publisher()
    if a.scenario == "park":
        park(pub, a.space, a.plate)
    elif a.scenario == "leave":
        leave(pub, a.space)
    elif a.scenario == "simultaneous":
        simultaneous(pub)
    else:
        traffic(pub, a.seconds)
