"""估算提交服务 —— 清洗 → 转发 → 入库。"""
from __future__ import annotations


def strip_forwards_payload(raw):
    """剔除模型不需要的额外字段，保留 features.schema.json 的 7 个。"""
    from ..schemas import FEATURE_ORDER
    return {k: raw[k] for k in FEATURE_ORDER if k in raw}
