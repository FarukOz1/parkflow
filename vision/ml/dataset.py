"""Loads labelled parking-space crops from disk.

Supported layouts (all found automatically under --data):

* PKLot "PKLotSegmented":  <lot>/<weather>/<date>/{Empty,Occupied}/*.jpg   [7]
* Our own recorded crops:   <anything>/{empty,free,occupied}/*.jpg
* CNRPark-EXT:              a label file with lines "relative/path.jpg 0|1"  [8]
                            (pass it with --labels; 0 = free, 1 = occupied)

The report notes (§3.3) that the hard problem is generalising to car parks not
seen in training, so `group_of()` returns the top-level folder (e.g. the PKLot
lot name) and train.py can hold out whole groups for validation.
"""
from __future__ import annotations

from pathlib import Path

import cv2
import numpy as np
import torch
from torch.utils.data import Dataset

from .model import INPUT_SIZE, MEAN, STD

FREE_NAMES = {"empty", "free"}
OCCUPIED_NAMES = {"occupied", "busy", "full"}
IMAGE_EXT = {".jpg", ".jpeg", ".png", ".bmp"}


def scan_folders(root: str | Path) -> list[tuple[Path, int]]:
    root = Path(root)
    items = []
    for p in root.rglob("*"):
        if p.suffix.lower() not in IMAGE_EXT:
            continue
        name = p.parent.name.lower()
        if name in FREE_NAMES:
            items.append((p, 0))
        elif name in OCCUPIED_NAMES:
            items.append((p, 1))
    return sorted(items)


def scan_label_file(labels: str | Path, image_root: str | Path) -> list[tuple[Path, int]]:
    image_root = Path(image_root)
    items = []
    for line in Path(labels).read_text().splitlines():
        parts = line.split()
        if len(parts) == 2:
            items.append((image_root / parts[0], int(parts[1])))
    return items


def group_of(path: Path, root: str | Path) -> str:
    rel = path.relative_to(root)
    return rel.parts[0] if len(rel.parts) > 1 else "default"


def preprocess(bgr: np.ndarray) -> torch.Tensor:
    """BGR crop (any size) -> normalised 3xHxW tensor. Shared by training and inference."""
    rgb = cv2.cvtColor(cv2.resize(bgr, (INPUT_SIZE, INPUT_SIZE)), cv2.COLOR_BGR2RGB)
    x = rgb.astype(np.float32) / 255.0
    x = (x - np.array(MEAN, dtype=np.float32)) / np.array(STD, dtype=np.float32)
    return torch.from_numpy(x.transpose(2, 0, 1).copy())


def augment(bgr: np.ndarray, rng: np.random.Generator) -> np.ndarray:
    """Light augmentation for indoor car parks: brightness, contrast, flips, shadows."""
    img = bgr.astype(np.float32)
    img = img * rng.uniform(0.6, 1.4) + rng.uniform(-30, 30)          # lighting changes
    if rng.random() < 0.5:
        img = img[:, ::-1]                                              # mirror
    if rng.random() < 0.3:                                              # pillar / shadow band
        h, w = img.shape[:2]
        x0 = int(rng.integers(0, w)); bw = int(rng.integers(w // 8, w // 3))
        img[:, x0:x0 + bw] *= rng.uniform(0.4, 0.8)
    return np.clip(img, 0, 255).astype(np.uint8)


class SpaceCrops(Dataset):
    def __init__(self, items: list[tuple[Path, int]], train: bool = False, seed: int = 0):
        self.items = items
        self.train = train
        self.rng = np.random.default_rng(seed)

    def __len__(self):
        return len(self.items)

    def __getitem__(self, i):
        path, label = self.items[i]
        img = cv2.imread(str(path))
        if img is None:
            raise FileNotFoundError(path)
        if self.train:
            img = augment(img, self.rng)
        return preprocess(img), label
