"""回归指标：R² / RMSE / MAE，并按目标列双峰分档给指标。"""
from __future__ import annotations

import numpy as np
from sklearn.metrics import mean_absolute_error, mean_squared_error, r2_score


def compute_metrics(y_true: np.ndarray, y_pred: np.ndarray) -> dict:
    y_true = np.asarray(y_true, dtype=float)
    y_pred = np.asarray(y_pred, dtype=float)
    return {
        "r2": float(r2_score(y_true, y_pred)),
        "rmse": float(np.sqrt(mean_squared_error(y_true, y_pred))),
        "mae": float(mean_absolute_error(y_true, y_pred)),
    }


def segment_metrics(y_true: np.ndarray, y_pred: np.ndarray, threshold: float | None = None) -> dict:
    """按真实价格中位数分低 / 高价位段；两段都带 count 提示样本量。"""
    y_true = np.asarray(y_true, dtype=float)
    y_pred = np.asarray(y_pred, dtype=float)
    cutoff = float(np.median(y_true)) if threshold is None else float(threshold)
    low_mask = y_true <= cutoff
    result = {}
    for label, mask in (("low", low_mask), ("high", ~low_mask)):
        count = int(mask.sum())
        if count == 0:
            result[label] = {"count": 0, "r2": None, "rmse": None, "mae": None}
            continue
        result[label] = {"count": count, **compute_metrics(y_true[mask], y_pred[mask])}
    return result
