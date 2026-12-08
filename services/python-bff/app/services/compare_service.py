"""并排对比聚合 —— 字段对齐、历史+live 混搭。"""
from __future__ import annotations

from ..schemas import FEATURE_ORDER


def align_rows_to_feature_order(rows, feature_order=None):
    order = feature_order or FEATURE_ORDER
    aligned = []
    for row in rows:
        features_only = {k: row[k] for k in order if k in row}
        aligned.append({"features": features_only})
    return aligned


def build_feature_order():
    return list(FEATURE_ORDER)
