"""读取 contracts/schemas/features.schema.json —— 7 个特征的唯一契约源。

启动时把契约与 Pydantic 模型做字段 / 顺序 / 边界断言；契约改了但代码没改会直接启动失败，
避免 Python / Java / TypeScript 三侧 DTO 漂移（project_design.md 4.1、9.3 约定 1）。
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from pathlib import Path

from app.config import settings


@dataclass(frozen=True)
class FeatureSpec:
    name: str
    json_type: str
    minimum: float
    maximum: float
    multiple_of: float | None
    training_min: float
    training_max: float
    unit: str
    description: str


class Contract:
    def __init__(self, document: dict):
        self.document = document
        self.feature_order: list[str] = list(document["x-feature-order"])
        self.excluded_columns: list[str] = list(document["x-excluded-columns"])
        self.specs: dict[str, FeatureSpec] = {}
        for name in self.feature_order:
            prop = document["properties"][name]
            low, high = prop["x-training-range"]
            self.specs[name] = FeatureSpec(
                name=name,
                json_type=prop["type"],
                minimum=float(prop["minimum"]),
                maximum=float(prop["maximum"]),
                multiple_of=float(prop["multipleOf"]) if "multipleOf" in prop else None,
                training_min=float(low),
                training_max=float(high),
                unit=prop.get("x-unit-assumption", "无量纲（数据集未标注）"),
                description=prop.get("description", ""),
            )
        self.training_ranges: dict[str, tuple[float, float]] = {
            name: (spec.training_min, spec.training_max) for name, spec in self.specs.items()
        }

    def assert_matches(self, names: list[str]) -> None:
        if names != self.feature_order:
            raise RuntimeError(
                f"特征顺序与契约不一致：运行时 {names} / 契约 {self.feature_order}"
            )


def load_contract(path: Path | None = None) -> Contract:
    target = path or (settings.contracts_dir / "schemas" / "features.schema.json")
    if not target.exists():
        raise RuntimeError(f"找不到契约文件：{target}；请设置 ML_CONTRACTS_DIR")
    return Contract(json.loads(target.read_text(encoding="utf-8")))


contract = load_contract()
FEATURE_ORDER = contract.feature_order
TRAINING_RANGES = contract.training_ranges


def assert_matches_pydantic() -> bool:
    """CT-SCHEMA-01 与进程启动都会调用：校验字段集合、顺序、硬边界、类型。"""
    from annotated_types import Ge, Le

    from app.schemas import HouseFeatures

    fields = HouseFeatures.model_fields
    contract.assert_matches(list(fields))
    for name, field in fields.items():
        spec = contract.specs[name]
        lower = upper = None
        for meta in field.metadata:
            if isinstance(meta, Ge):
                lower = float(meta.ge)
            elif isinstance(meta, Le):
                upper = float(meta.le)
        if lower != spec.minimum or upper != spec.maximum:
            raise RuntimeError(
                f"{name} 硬边界与契约不一致：运行时 [{lower}, {upper}] / 契约 [{spec.minimum}, {spec.maximum}]"
            )
        expected_type = "integer" if field.annotation is int else "number"
        if spec.json_type != expected_type:
            raise RuntimeError(f"{name} 类型与契约不一致：{field.annotation} / {spec.json_type}")
    return True
