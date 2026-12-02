from __future__ import annotations


def binary_report(y_true: list[int], y_pred: list[int]) -> dict:
    """Accuracy / precision / recall / F1 for the 'occupied' class + confusion matrix."""
    tp = sum(1 for t, p in zip(y_true, y_pred) if t == 1 and p == 1)
    tn = sum(1 for t, p in zip(y_true, y_pred) if t == 0 and p == 0)
    fp = sum(1 for t, p in zip(y_true, y_pred) if t == 0 and p == 1)
    fn = sum(1 for t, p in zip(y_true, y_pred) if t == 1 and p == 0)
    n = max(1, len(y_true))
    precision = tp / (tp + fp) if tp + fp else 0.0
    recall = tp / (tp + fn) if tp + fn else 0.0
    f1 = 2 * precision * recall / (precision + recall) if precision + recall else 0.0
    return {
        "samples": len(y_true),
        "accuracy": round((tp + tn) / n, 4),
        "precision_occupied": round(precision, 4),
        "recall_occupied": round(recall, 4),
        "f1_occupied": round(f1, 4),
        "confusion": {"true_free": {"free": tn, "occupied": fp}, "true_occupied": {"free": fn, "occupied": tp}},
    }
