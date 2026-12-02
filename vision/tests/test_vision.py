import unittest

from plate_reader import PlateVoter, normalize_plate
from occupancy import SpaceState
from entry_camera import GateTracker


class PlateTests(unittest.TestCase):
    def test_valid(self):
        self.assertEqual(normalize_plate("34abc123"), "34 ABC 123")
        self.assertEqual(normalize_plate("06 A 1234"), "06 A 1234")
        self.assertEqual(normalize_plate("O6AB12"), "06 AB 12")
        self.assertEqual(normalize_plate("3S ABC 12"), "35 ABC 12")

    def test_position_fix_only_when_needed(self):
        self.assertEqual(normalize_plate("34A8C123"), "34 ABC 123")   # 8 in letter block -> B
        self.assertEqual(normalize_plate("34ABC12S"), "34 ABC 125")   # S in digit block -> 5
        self.assertEqual(normalize_plate("34AB12"), "34 AB 12")       # valid as read: untouched

    def test_invalid(self):
        for raw in ["", None, "99ABC123", "00ABC12", "34ABCD12", "HELLO"]:
            self.assertIsNone(normalize_plate(raw), raw)

    def test_voter_needs_agreement(self):
        v = PlateVoter(min_votes=3)
        self.assertIsNone(v.add("34ABC123"))
        self.assertIsNone(v.add("34ABG123"))   # misread -> a different valid plate
        self.assertIsNone(v.add("garbage"))    # rejected
        self.assertIsNone(v.add("34 abc 123"))
        self.assertEqual(v.add("34ABC123"), "34 ABC 123")


class SpaceStateTests(unittest.TestCase):
    def test_needs_consecutive_frames(self):
        s = SpaceState(needed=3)
        self.assertFalse(s.update("occupied"))
        self.assertFalse(s.update("occupied"))
        self.assertTrue(s.update("occupied"))
        self.assertEqual(s.status, "occupied")

    def test_flicker_is_ignored(self):
        s = SpaceState(needed=3)
        for p in ["occupied", "free", "occupied", "free", "occupied"]:
            self.assertFalse(s.update(p))
        self.assertEqual(s.status, "free")


class GateTrackerTests(unittest.TestCase):
    def feed(self, tracker, readings, t0=0.0):
        return [p for i, r in enumerate(readings) if (p := tracker.update(r, t0 + i * 0.2))]

    def test_one_event_per_vehicle(self):
        t = GateTracker(min_votes=3, gap=3)
        out = self.feed(t, ["34 ABC 123"] * 10)
        self.assertEqual(out, ["34 ABC 123"])

    def test_misread_outvoted(self):
        t = GateTracker(min_votes=3, gap=3)
        out = self.feed(t, ["34 ABC 128", "34 ABC 123", None, "34 ABC 123", "34 ABC 123"])
        self.assertEqual(out, ["34 ABC 123"])

    def test_next_vehicle_after_empty_gate(self):
        t = GateTracker(min_votes=2, gap=3)
        out = self.feed(t, ["34 ABC 123"] * 3 + [None] * 3 + ["06 TST 42"] * 3)
        self.assertEqual(out, ["34 ABC 123", "06 TST 42"])

    def test_same_plate_cooldown(self):
        t = GateTracker(min_votes=2, gap=2, cooldown_s=60)
        out = self.feed(t, ["34 ABC 123"] * 3 + [None] * 3 + ["34 ABC 123"] * 3)
        self.assertEqual(out, ["34 ABC 123"])           # waited at the barrier: one session
        self.assertEqual(self.feed(t, [None] * 3 + ["34 ABC 123"] * 3, t0=120), ["34 ABC 123"])

    def test_disagreeing_frames_publish_nothing(self):
        # live test with a tilted plate: the frames kept disagreeing
        t = GateTracker(min_votes=3, gap=3)
        out = self.feed(t, ["46 G 2259", "14 GG 2259", "34 GG 2259", "46 G 2259", "14 GG 2259", "34 GG 2259"])
        self.assertEqual(out, [])

    def test_misread_of_car_just_let_in_is_ignored(self):
        t = GateTracker(min_votes=2, gap=2, cooldown_s=60)
        out = self.feed(t, ["34 GG 2259"] * 3 + [None] * 3 + ["14 GG 2259"] * 3)
        self.assertEqual(out, ["34 GG 2259"])


class TiltedPlateTests(unittest.TestCase):
    def test_tilted_plate_keeps_first_digit(self):
        # plate shown on a phone screen, tilted ~18 degrees (live iPhone test):
        # a fixed left cut used to drop the "3" and read "46 G 2259"
        import cv2
        from pathlib import Path
        from plate_reader import read_plate_detailed
        img = cv2.imread(str(Path(__file__).with_name("egik_plaka_34GG2259.png")))
        self.assertEqual(read_plate_detailed(img)["plate"], "34 GG 2259")


if __name__ == "__main__":
    unittest.main()
