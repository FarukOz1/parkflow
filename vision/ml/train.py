"""Train the occupancy CNN (objective O1, target >= 90% on test data).

    # PKLot: train on two lots, validate on the third (generalisation, report §3.3)
    python -m ml.train --data data/PKLotSegmented --val-groups UFPR05 --epochs 8

    # Fine-tune on our own recorded crops (WP2 Plan B)
    python -m ml.train --data data/own --init models/occupancy.pt --epochs 5

    # CNRPark-EXT label file
    python -m ml.train --data data/cnrpark_ext/PATCHES --labels data/cnrpark_ext/LABELS/train.txt \
        --val-labels data/cnrpark_ext/LABELS/val.txt

The best model (by validation accuracy) is written to --out together with its
validation report as JSON next to it.
"""
from __future__ import annotations

import argparse
import json
import random
import time
from pathlib import Path

import torch
from torch import nn
from torch.utils.data import DataLoader

from . import model as M
from .dataset import SpaceCrops, group_of, scan_folders, scan_label_file
from .metrics import binary_report


def pick_device() -> str:
    if torch.backends.mps.is_available():
        return "mps"          # Apple Silicon GPU
    return "cuda" if torch.cuda.is_available() else "cpu"


def split(items, root, val_groups: list[str] | None, val_ratio: float, seed: int):
    if val_groups:
        train = [it for it in items if group_of(it[0], root) not in val_groups]
        val = [it for it in items if group_of(it[0], root) in val_groups]
    else:
        items = items[:]
        random.Random(seed).shuffle(items)
        k = int(len(items) * val_ratio)
        val, train = items[:k], items[k:]
    return train, val


@torch.no_grad()
def predict(net, loader, device):
    net.eval()
    y_true, y_pred = [], []
    for x, y in loader:
        y_pred += net(x.to(device)).argmax(1).cpu().tolist()
        y_true += y.tolist()
    return y_true, y_pred


def main(argv=None):
    ap = argparse.ArgumentParser()
    ap.add_argument("--data", required=True)
    ap.add_argument("--labels", help="CNRPark-EXT style label file")
    ap.add_argument("--val-labels", help="separate label file for validation (e.g. CNRPark-EXT val.txt)")
    ap.add_argument("--val-groups", nargs="*", help="top-level folders used only for validation")
    ap.add_argument("--val-ratio", type=float, default=0.2)
    ap.add_argument("--max-samples", type=int, default=0, help="subsample for quick runs (0 = all)")
    ap.add_argument("--epochs", type=int, default=8)
    ap.add_argument("--batch", type=int, default=128)
    ap.add_argument("--lr", type=float, default=2e-3)
    ap.add_argument("--init", help="checkpoint to fine-tune from")
    ap.add_argument("--out", default="models/occupancy.pt")
    ap.add_argument("--seed", type=int, default=0)
    a = ap.parse_args(argv)

    torch.manual_seed(a.seed)
    items = scan_label_file(a.labels, a.data) if a.labels else scan_folders(a.data)
    if not items:
        raise SystemExit(f"no labelled images found under {a.data}")
    if a.max_samples and len(items) > a.max_samples:
        items = random.Random(a.seed).sample(items, a.max_samples)
    if a.val_labels:
        train_items, val_items = items, scan_label_file(a.val_labels, a.data)
    else:
        train_items, val_items = split(items, a.data, a.val_groups, a.val_ratio, a.seed)
    print(f"train={len(train_items)} val={len(val_items)} "
          f"occupied share={sum(l for _, l in items) / len(items):.2f}")

    device = pick_device()
    net = M.load(a.init, device).train() if a.init else M.ParkNet().to(device)
    print(f"device={device} params={M.count_parameters(net):,}")

    train_dl = DataLoader(SpaceCrops(train_items, train=True, seed=a.seed), batch_size=a.batch, shuffle=True, num_workers=0)
    val_dl = DataLoader(SpaceCrops(val_items), batch_size=a.batch, num_workers=0)
    opt = torch.optim.AdamW(net.parameters(), lr=a.lr, weight_decay=1e-4)
    sched = torch.optim.lr_scheduler.CosineAnnealingLR(opt, T_max=max(1, a.epochs))
    loss_fn = nn.CrossEntropyLoss()

    Path(a.out).parent.mkdir(parents=True, exist_ok=True)
    best = -1.0
    for epoch in range(1, a.epochs + 1):
        net.train()
        t0, total, n = time.time(), 0.0, 0
        for x, y in train_dl:
            x, y = x.to(device), y.to(device)
            opt.zero_grad()
            loss = loss_fn(net(x), y)
            loss.backward()
            opt.step()
            total += loss.item() * len(y)
            n += len(y)
        sched.step()
        report = binary_report(*predict(net, val_dl, device))
        print(f"epoch {epoch}: loss={total / max(n, 1):.4f} val_acc={report['accuracy']:.4f} ({time.time() - t0:.0f}s)")
        if report["accuracy"] > best:
            best = report["accuracy"]
            M.save(net.cpu(), a.out, {"epoch": epoch, "val": report, "data": str(a.data)})
            net.to(device)
            Path(a.out).with_suffix(".json").write_text(json.dumps(report, indent=2))
    print(f"best val accuracy {best:.4f} -> {a.out}")
    return best


if __name__ == "__main__":
    main()
