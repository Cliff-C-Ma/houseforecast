"""配置：读环境变量，默认值适配本地开发与 docker-compose。"""
from __future__ import annotations

import os
from pathlib import Path


BASE_DIR = Path(__file__).resolve().parents[1]

_service_contracts = BASE_DIR / "contracts"
_repo_contracts = Path(__file__).resolve().parents[3] / "contracts"

if (_service_contracts / "schemas" / "features.schema.json").exists():
    CONTRACTS_DIR = _service_contracts
elif (_repo_contracts / "schemas" / "features.schema.json").exists():
    CONTRACTS_DIR = _repo_contracts
else:
    CONTRACTS_DIR = _service_contracts

FEATURES_SCHEMA_PATH = CONTRACTS_DIR / "schemas" / "features.schema.json"
BFF_SCHEMA_PATH = CONTRACTS_DIR / "schemas" / "python-bff.schema.json"

ML_MODEL_URL = os.environ.get("ML_MODEL_URL", "http://localhost:8000")
ML_MODEL_PREDICT_URL = f"{ML_MODEL_URL}/predict"
ML_MODEL_HEALTH_URL = f"{ML_MODEL_URL}/health"
ML_MODEL_INFO_URL = f"{ML_MODEL_URL}/model-info"

JAVA_MARKET_URL = os.environ.get("JAVA_MARKET_URL", "http://localhost:8080")
JAVA_MARKET_HEALTH_URL = f"{JAVA_MARKET_URL}/health"

HTTP_TIMEOUT_SECONDS = float(os.environ.get("PYTHON_BFF_HTTP_TIMEOUT", "5.0"))

DB_PATH = os.environ.get(
    "PYTHON_BFF_DB_PATH",
    str(BASE_DIR / "data" / "history.sqlite3"),
)

MAX_BATCH_SIZE = int(os.environ.get("PYTHON_BFF_MAX_BATCH", "1000"))
MAX_COMPARE_COUNT = int(os.environ.get("PYTHON_BFF_MAX_COMPARE", "10"))

APP_VERSION = "1.0.0"