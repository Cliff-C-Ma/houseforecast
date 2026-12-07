"""数据集读取：两份 CSV 均带 UTF-8 BOM，必须用 utf-8-sig。"""
from __future__ import annotations

from pathlib import Path

import numpy as np
import pandas as pd

from app.config import settings
from app.contract import FEATURE_ORDER


def assign_template_groups(ids: np.ndarray) -> np.ndarray:
    """第 31-50 行是第 1-20 行的扰动副本，归入同一「房源模板」组，防止随机划分泄漏。"""
    values = np.asarray(ids, dtype=int)
    return np.where(values <= 30, values, values - 30)


def load_training_dataset(path: Path | str | None = None):
    source = Path(path) if path is not None else settings.dataset_path
    frame = pd.read_csv(source, encoding="utf-8-sig")
    expected = ["id", *FEATURE_ORDER, "price"]
    if list(frame.columns) != expected:
        raise ValueError(f"训练数据列名或顺序不符：{list(frame.columns)}，期望 {expected}")
    if frame.isna().any().any():
        raise ValueError("训练数据存在缺失值，请先清洗")

    X = frame[FEATURE_ORDER].astype(float)
    y = frame["price"].astype(float)
    groups = assign_template_groups(frame["id"].to_numpy())
    return X, y, groups


def load_prediction_inputs(path: Path | str | None = None) -> list[dict]:
    """TestDataForPrediction.csv 无 id / price，是 10 行现成的批量预测输入。"""
    source = Path(path) if path is not None else settings.dataset_path.parent / "TestDataForPrediction.csv"
    frame = pd.read_csv(source, encoding="utf-8-sig")
    if list(frame.columns) != FEATURE_ORDER:
        raise ValueError(f"预测输入字段不符：{list(frame.columns)}，期望 {FEATURE_ORDER}")
    return frame.to_dict(orient="records")
