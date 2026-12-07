"""训练：Pipeline(StandardScaler, Ridge) + 按房源模板分组的 GroupKFold(5) 交叉验证。

为什么不用随机 80/20：50 行里第 31-50 行是前 20 行的扰动副本，随机划分会让近似样本同时进
训练与验证，指标虚高。分组划分 + out-of-fold 指标如实写进 model-info（project_design.md 3.1 / 8.4）。
"""
from __future__ import annotations

import json
from dataclasses import dataclass
from datetime import datetime, timezone
from pathlib import Path

import joblib
import numpy as np
from sklearn.linear_model import Ridge
from sklearn.model_selection import GroupKFold
from sklearn.pipeline import Pipeline
from sklearn.preprocessing import StandardScaler

from app import contract, data, metrics as metrics_module
from app.config import settings
from app.data import assign_template_groups

MODEL_TYPE = "Ridge"


@dataclass
class TrainingResult:
    pipeline: Pipeline
    metrics: dict
    feature_order: list[str]
    training_ranges: dict
    training_samples: int
    model_version: str
    schema_version: str


def build_pipeline() -> Pipeline:
    return Pipeline(
        [
            ("scaler", StandardScaler()),
            ("regressor", Ridge(alpha=1.0, random_state=settings.seed)),
        ]
    )


def group_kfold_splits(X, y, groups, n_splits: int = 5):
    return list(GroupKFold(n_splits=n_splits).split(X, y, groups))


def cross_validate(X, y, groups, n_splits: int = 5) -> dict:
    out_of_fold = np.zeros(len(y), dtype=float)
    for train_idx, valid_idx in group_kfold_splits(X, y, groups, n_splits):
        fitted = build_pipeline()
        fitted.fit(X.iloc[train_idx], y.iloc[train_idx])
        out_of_fold[valid_idx] = fitted.predict(X.iloc[valid_idx])
    result = metrics_module.compute_metrics(y.to_numpy(), out_of_fold)
    result.update(
        {
            "evaluation": f"GroupKFold({n_splits}) out-of-fold，按房源模板分组",
            "n_splits": n_splits,
            "grouping": "id 31-50 与 id 1-20 归入同一模板组，避免近似重复记录泄漏",
            "segment_metrics": metrics_module.segment_metrics(y.to_numpy(), out_of_fold),
        }
    )
    return result


def train_model(dataset_path: Path | str | None = None) -> TrainingResult:
    X, y, groups = data.load_training_dataset(dataset_path)
    contract.contract.assert_matches(list(X.columns))
    evaluation = cross_validate(X, y, groups)
    pipeline = build_pipeline()
    pipeline.fit(X, y)
    return TrainingResult(
        pipeline=pipeline,
        metrics=evaluation,
        feature_order=list(contract.FEATURE_ORDER),
        training_ranges={name: list(bounds) for name, bounds in contract.TRAINING_RANGES.items()},
        training_samples=int(len(y)),
        model_version=settings.model_version,
        schema_version=settings.schema_version,
    )


def write_artifacts(result: TrainingResult, out_dir: Path | None = None) -> dict[str, Path]:
    target = Path(out_dir) if out_dir is not None else settings.artifacts_dir
    target.mkdir(parents=True, exist_ok=True)

    model_path = target / "model.joblib"
    metrics_path = target / "metrics.json"
    schema_path = target / "feature_schema.json"

    payload = {
        "pipeline": result.pipeline,
        "model_version": result.model_version,
        "schema_version": result.schema_version,
        "feature_order": result.feature_order,
        "training_ranges": result.training_ranges,
        "training_samples": result.training_samples,
        "model_type": MODEL_TYPE,
    }
    joblib.dump(payload, model_path)

    metrics_path.write_text(
        json.dumps(
            {
                "model_version": result.model_version,
                "schema_version": result.schema_version,
                "training_samples": result.training_samples,
                "training_source": "docs/HousePriceDataset.csv",
                "trained_at": datetime.now(timezone.utc).isoformat(),
                "model_type": MODEL_TYPE,
                "metrics": result.metrics,
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    schema_path.write_text(
        json.dumps(
            {
                "model_version": result.model_version,
                "schema_version": result.schema_version,
                "feature_order": result.feature_order,
                "training_ranges": result.training_ranges,
                "training_samples": result.training_samples,
                "target": "price",
                "seed": settings.seed,
                "source_contract": "contracts/schemas/features.schema.json",
            },
            ensure_ascii=False,
            indent=2,
        ),
        encoding="utf-8",
    )
    return {"model": model_path, "metrics": metrics_path, "feature_schema": schema_path}


if __name__ == "__main__":
    result = train_model()
    written = write_artifacts(result)
    print(f"训练完成：{result.training_samples} 行，{len(result.feature_order)} 个特征")
    print(f"  evaluation = {result.metrics['evaluation']}")
    print(f"  R²={result.metrics['r2']:.4f}  RMSE={result.metrics['rmse']:.2f}  MAE={result.metrics['mae']:.2f}")
    for name, path in written.items():
        print(f"  {name}: {path}")
