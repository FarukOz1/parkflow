"""Compact CNN for parking-space occupancy (report §3.3, §4.2).

Inspired by mAlexNet from Amato et al. [8]: a few small conv layers are enough
to classify one cropped space as free/occupied, fast enough for near real-time.
Input: 3x96x96 RGB crop (see occupancy.crop_space). Output: logits [free, occupied].
"""
from __future__ import annotations

import torch
from torch import nn

CLASSES = ("free", "occupied")
INPUT_SIZE = 96
# ImageNet-style normalisation; also used at inference time.
MEAN = (0.485, 0.456, 0.406)
STD = (0.229, 0.224, 0.225)


class ParkNet(nn.Module):
    def __init__(self, num_classes: int = 2):
        super().__init__()
        self.features = nn.Sequential(
            nn.Conv2d(3, 16, 5, stride=2, padding=2), nn.BatchNorm2d(16), nn.ReLU(inplace=True),
            nn.MaxPool2d(2),                                    # 24x24
            nn.Conv2d(16, 32, 3, padding=1), nn.BatchNorm2d(32), nn.ReLU(inplace=True),
            nn.MaxPool2d(2),                                    # 12x12
            nn.Conv2d(32, 48, 3, padding=1), nn.BatchNorm2d(48), nn.ReLU(inplace=True),
            nn.MaxPool2d(2),                                    # 6x6
            nn.Conv2d(48, 64, 3, padding=1), nn.BatchNorm2d(64), nn.ReLU(inplace=True),
            nn.AdaptiveAvgPool2d(1),
        )
        self.classifier = nn.Sequential(nn.Flatten(), nn.Dropout(0.3), nn.Linear(64, num_classes))

    def forward(self, x):
        return self.classifier(self.features(x))


def count_parameters(model: nn.Module) -> int:
    return sum(p.numel() for p in model.parameters())


def save(model: ParkNet, path: str, meta: dict | None = None) -> None:
    torch.save({"state_dict": model.state_dict(), "classes": CLASSES, "input_size": INPUT_SIZE,
                "meta": meta or {}}, path)


def load(path: str, device: str = "cpu") -> ParkNet:
    ckpt = torch.load(path, map_location=device, weights_only=False)
    model = ParkNet(len(ckpt["classes"]))
    model.load_state_dict(ckpt["state_dict"])
    return model.eval().to(device)
