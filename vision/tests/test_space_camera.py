import shutil
import unittest

try:
    import cv2  # noqa: F401
    import pytesseract  # noqa: F401
    HAVE_OCR = shutil.which("tesseract") is not None
except ImportError:  # the pure-Python tests still run without OpenCV
    HAVE_OCR = False


@unittest.skipUnless(HAVE_OCR, "needs OpenCV + Tesseract")
class SpaceCameraTests(unittest.TestCase):
    def setUp(self):
        import space_camera
        self.sc = space_camera
        self.cams = space_camera.load_cameras()

    def test_one_camera_per_row(self):
        self.assertEqual(sorted(self.cams), ["cam-B1-A", "cam-B1-B", "cam-B2-A", "cam-B2-B"])
        self.assertEqual(self.cams["cam-B2-A"]["spaces"][2], "B2-A3")
        self.assertEqual(self.sc.camera_for_space("B1-B4", self.cams)["id"], "cam-B1-B")

    def test_reads_space_and_plate(self):
        cam = self.cams["cam-B2-A"]
        cars = {"B2-A3": "34 ABC 123", "B2-A6": "06 KL 4821"}
        res = self.sc.analyze(self.sc.render_camera(cam, cars, seed=3))
        by_space = {b["space"]: b for b in res["bays"]}
        self.assertEqual(sorted(by_space), cam["spaces"])                 # every sign read
        self.assertEqual(by_space["B2-A3"]["plate"], "34 ABC 123")
        self.assertEqual(by_space["B2-A6"]["plate"], "06 KL 4821")
        self.assertEqual(by_space["B2-A1"]["status"], "free")
        self.assertEqual(res["unassigned"], [])

    def test_photo_without_signs_gives_unassigned_plate(self):
        res = self.sc.analyze(self.sc.render_gate("34 ABC 123", seed=1))
        self.assertEqual(res["bays"], [])
        self.assertEqual([u["plate"] for u in res["unassigned"]], ["34 ABC 123"])

    def test_known_camera_without_readable_signs_uses_layout(self):
        cam = self.cams["cam-B1-A"]
        frame = self.sc.render_camera(cam, {"B1-A2": "35 A 1234"}, seed=4)
        frame[:self.sc.WALL_H] = 90                                        # signs covered / too dark
        res = self.sc.analyze(frame, cam)
        self.assertEqual(res["signs"], 0)
        b = {x["space"]: x for x in res["bays"]}
        self.assertEqual(b["B1-A2"]["plate"], "35 A 1234")


if __name__ == "__main__":
    unittest.main()
