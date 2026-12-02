"""One interface for both occupancy classifiers.

    clf = make_classifier("models/occupancy.pt")   # CNN (needs torch)
    clf = make_classifier(None)                     # OpenCV baseline
    status, confidence = clf(bgr_crop)

Every classifier takes a BGR crop of one space and returns ("free"|"occupied", 0..1).
"""
from __future__ import annotations

from typing import Callable

Classifier = Callable[[object], "tuple[str, float]"]


def baseline_classifier(edge_threshold: float = 0.06) -> Classifier:
    """An empty space is mostly flat floor; a car produces many edges."""
    import cv2

    def classify(bgr):
        gray = cv2.GaussianBlur(cv2.cvtColor(cv2.resize(bgr, (96, 96)), cv2.COLOR_BGR2GRAY), (5, 5), 0)
        density = float((cv2.Canny(gray, 50, 150) > 0).mean())
        status = "occupied" if density > edge_threshold else "free"
        return status, round(min(1.0, abs(density - edge_threshold) / edge_threshold), 3)

    return classify


def cnn_classifier(model_path: str) -> Classifier:
    import torch
    from ml.dataset import preprocess
    from ml.model import CLASSES, load

    net = load(model_path)

    @torch.no_grad()
    def classify(bgr):
        probs = torch.softmax(net(preprocess(bgr).unsqueeze(0)), dim=1)[0]
        k = int(probs.argmax())
        return CLASSES[k], round(float(probs[k]), 3)

    return classify


def make_classifier(model_path: str | None) -> Classifier:
    return cnn_classifier(model_path) if model_path else baseline_classifier()
