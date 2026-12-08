"""契约加载与同源断言 —— 启动时运行。"""
from __future__ import annotations

import json

from . import config
from .schemas import FEATURE_ORDER


def load_contracts():
    features = json.loads(config.FEATURES_SCHEMA_PATH.read_text(encoding="utf-8"))
    bff = json.loads(config.BFF_SCHEMA_PATH.read_text(encoding="utf-8"))
    return features, bff


def assert_contract_homology():
    features, _bff = load_contracts()
    contract_order = features["x-feature-order"]
    if contract_order != FEATURE_ORDER:
        raise RuntimeError(
            f"Contract drift: features.schema.json order={contract_order} "
            f"vs app.schemas.FEATURE_ORDER={FEATURE_ORDER}"
        )
    return True
