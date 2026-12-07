"""配置全部环境变量化（project_design.md 9.3 约定 3）：换地址、端口、批量上限不重打镜像。"""
from __future__ import annotations

import os
from dataclasses import dataclass
from pathlib import Path

SERVICE_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = SERVICE_ROOT.parents[1]


def _pick(env_name: str, candidates: list[Path], marker: str | None = None) -> Path:
    value = os.environ.get(env_name)
    if value:
        return Path(value)
    for candidate in candidates:
        if marker is None or (candidate / marker).exists():
            return candidate
    return candidates[0]


@dataclass
class Settings:
    artifacts_dir: Path
    contracts_dir: Path
    dataset_path: Path
    max_batch_size: int
    model_version: str
    schema_version: str
    model_url: str
    seed: int


def load_settings() -> Settings:
    return Settings(
        artifacts_dir=_pick("ML_ARTIFACTS_DIR", [SERVICE_ROOT / "artifacts", Path("/app/artifacts")]),
        contracts_dir=_pick(
            "ML_CONTRACTS_DIR",
            [REPO_ROOT / "contracts", SERVICE_ROOT / "contracts", Path("/app/contracts")],
            marker="schemas/features.schema.json",
        ),
        dataset_path=Path(
            os.environ.get("ML_DATASET_PATH", str(REPO_ROOT / "docs" / "HousePriceDataset.csv"))
        ),
        max_batch_size=int(os.environ.get("ML_MAX_BATCH_SIZE", "1000")),
        model_version=os.environ.get("ML_MODEL_VERSION", "1.0.0"),
        schema_version=os.environ.get("ML_SCHEMA_VERSION", "1.0.0"),
        model_url=os.environ.get("ML_MODEL_URL", "http://localhost:8000"),
        seed=int(os.environ.get("ML_RANDOM_SEED", "42")),
    )


settings = load_settings()
