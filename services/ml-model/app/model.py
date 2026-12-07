"""模型产物加载与推理。服务本身无状态：产物只读、随镜像固化，可直接水平扩容。"""
from __future__ import annotations

import json
from pathlib import Path

import joblib
import numpy as np
import pandas as pd

from app.config import settings
from app.contract import contract

COEFFICIENT_DISCLAIMER = (
    "系数基于标准化特征，且数据集存在强多重共线性；仅用于预测，不可作因果解读。"
    "distance_to_city_center 在本合成数据中与价格正相关，属数据伪影。"
)


class ModelNotReady(Exception):
    """产物缺失或校验失败时，由 main.py 统一转成 503 结构化错误。"""


class ModelRegistry:
    def __init__(self, artifacts_dir: Path | None = None):
        self.artifacts_dir = Path(artifacts_dir) if artifacts_dir is not None else settings.artifacts_dir
        self.payload: dict | None = None
        self.load_error: str | None = None

    @property
    def ready(self) -> bool:
        return self.payload is not None

    def load(self) -> None:
        path = self.artifacts_dir / "model.joblib"
        if not path.exists():
            self.load_error = f"缺少模型产物 {path}，请先运行 scripts/train.sh"
            return
        try:
            payload = joblib.load(path)
            if list(payload["feature_order"]) != contract.feature_order:
                raise ValueError("产物特征顺序与 contracts/schemas/features.schema.json 不一致")
            if payload["schema_version"] != settings.schema_version:
                raise ValueError(
                    f"产物 schema_version={payload['schema_version']} 与运行时 {settings.schema_version} 不一致"
                )
            self.payload = payload
            self.load_error = None
        except Exception as exc:  # noqa: BLE001 - 启动期错误统一转 503
            self.payload = None
            self.load_error = str(exc)

    def predict(self, rows: list[dict]) -> list[float]:
        if not self.ready:
            raise ModelNotReady(self.load_error or "模型未加载")
        frame = pd.DataFrame(
            [[float(row[name]) for name in contract.feature_order] for row in rows],
            columns=contract.feature_order,
        )
        return [float(value) for value in self.payload["pipeline"].predict(frame)]

    def warnings_for(self, row: dict) -> list[str]:
        """超出训练集范围不硬拒，只标注外推（8.4 第 3 条；测试集第 6 行触发 3 处）。"""
        warnings = []
        for name in contract.feature_order:
            low, high = contract.training_ranges[name]
            value = float(row[name])
            if value < low or value > high:
                warnings.append(
                    f"{name}={value} 超出训练范围 [{low:g}, {high:g}]，属于外推，预测可信度下降"
                )
        return warnings

    def health(self) -> dict:
        return {
            "status": "ok" if self.ready else "unavailable",
            "model_loaded": self.ready,
            "model_version": self.payload["model_version"] if self.ready else "unknown",
            "schema_version": self.payload["schema_version"] if self.ready else "unknown",
            "feature_count": len(contract.feature_order),
        }

    def info(self) -> dict:
        if not self.ready:
            raise ModelNotReady(self.load_error or "模型未加载")
        metrics_doc = json.loads((self.artifacts_dir / "metrics.json").read_text(encoding="utf-8"))
        schema_doc = json.loads((self.artifacts_dir / "feature_schema.json").read_text(encoding="utf-8"))
        pipeline = self.payload["pipeline"]
        scaler = pipeline.named_steps["scaler"]
        regressor = pipeline.named_steps["regressor"]

        coef = np.asarray(regressor.coef_, dtype=float)
        scale = np.asarray(scaler.scale_, dtype=float)
        mean = np.asarray(scaler.mean_, dtype=float)
        original_scale = coef / scale
        intercept = float(regressor.intercept_)
        intercept_original = float(intercept - np.dot(coef, mean / scale))

        coefficients = [
            {
                "name": name,
                "value": float(coef[index]),
                "original_scale_value": float(original_scale[index]),
            }
            for index, name in enumerate(contract.feature_order)
        ]
        return {
            "model_version": self.payload["model_version"],
            "schema_version": self.payload["schema_version"],
            "model_type": self.payload["model_type"],
            "feature_order": list(contract.feature_order),
            "coefficients": coefficients,
            "intercept": intercept,
            "intercept_original_scale": intercept_original,
            "metrics": metrics_doc["metrics"],
            "training_samples": metrics_doc["training_samples"],
            "training_source": metrics_doc["training_source"],
            "coefficient_disclaimer": COEFFICIENT_DISCLAIMER,
            "count": len(coefficients),
            "artifact_schema_version": schema_doc["schema_version"],
        }
