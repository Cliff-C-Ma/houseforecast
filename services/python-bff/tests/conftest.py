"""阶段 2 · python-bff 共享夹具。"""
import csv
import json
import sys
from pathlib import Path

import pytest
import respx
from jsonschema import Draft202012Validator

SERVICE_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = SERVICE_ROOT.parents[1]
sys.path.insert(0, str(SERVICE_ROOT))

DOCS_DIR = REPO_ROOT / "docs"
CONTRACTS_DIR = REPO_ROOT / "contracts"

F_ROW1 = {
    "square_footage": 1550, "bedrooms": 3, "bathrooms": 2.0, "year_built": 1997,
    "lot_size": 6800, "distance_to_city_center": 4.1, "school_rating": 7.6,
}

INT_FIELDS = {"square_footage", "bedrooms", "year_built", "lot_size", "id", "price"}


def read_csv_dicts(path):
    with open(path, encoding="utf-8-sig", newline="") as fh:
        return list(csv.DictReader(fh))


def typed(row):
    out = {}
    for key, value in row.items():
        out[key] = int(value) if key in INT_FIELDS else float(value)
    return out


@pytest.fixture(scope="session")
def predict_rows():
    return [typed(row) for row in read_csv_dicts(DOCS_DIR / "TestDataForPrediction.csv")]


@pytest.fixture(scope="session")
def features_schema():
    return json.loads(
        (CONTRACTS_DIR / "schemas" / "features.schema.json").read_text(encoding="utf-8")
    )


@pytest.fixture(scope="session")
def bff_schema():
    return json.loads(
        (CONTRACTS_DIR / "schemas" / "python-bff.schema.json").read_text(encoding="utf-8")
    )


@pytest.fixture(scope="session")
def bff_schema_merged(bff_schema, features_schema):
    merged = json.loads(json.dumps(bff_schema))
    merged["$defs"]["HouseFeatures"] = features_schema
    return merged


@pytest.fixture(scope="session")
def validate(bff_schema_merged):
    def _validate(instance, def_name):
        defs = bff_schema_merged["$defs"]
        schema = {**defs[def_name], "$defs": defs}
        Draft202012Validator(schema).validate(instance)
    return _validate


def _build_predict_response(body):
    import uuid
    if isinstance(body, list):
        rows = body
    else:
        rows = [body]
    predictions = []
    for idx, row in enumerate(rows):
        sqft = row.get("square_footage", 1500)
        bedrooms = row.get("bedrooms", 3)
        price = 250000.0 + (sqft - 1500) * 80 + bedrooms * 10000
        predictions.append({"index": idx, "predicted_price": round(price, 2), "warnings": []})
    return {
        "count": len(predictions),
        "predictions": predictions,
        "model_version": "1.0.0",
        "schema_version": "1.0.0",
        "request_id": str(uuid.uuid4()),
    }


@pytest.fixture
def client(tmp_path, monkeypatch):
    monkeypatch.setenv("ML_MODEL_URL", "http://ml-model:8000")
    monkeypatch.setenv("JAVA_MARKET_URL", "http://java-market:8080")
    monkeypatch.setenv("PYTHON_BFF_DB_PATH", str(tmp_path / "history.db"))
    from fastapi.testclient import TestClient
    from app.main import app
    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def ml_mock(respx_mock):
    import httpx

    def _predict_side_effect(request):
        body = json.loads(request.content or b"{}")
        return httpx.Response(200, json=_build_predict_response(body))

    def _health_side_effect(request):
        return httpx.Response(200, json={
            "status": "ok", "model_loaded": True, "model_version": "1.0.0",
            "schema_version": "1.0.0", "feature_count": 7,
        })

    respx_mock.post("http://ml-model:8000/predict").side_effect = _predict_side_effect
    respx_mock.get("http://ml-model:8000/health").side_effect = _health_side_effect
    respx_mock.get("http://java-market:8080/health").return_value = httpx.Response(200, json={
        "status": "ok", "dataset_loaded": True, "dataset_row_count": 50,
        "ml_model_status": "ok",
    })
    return respx_mock


@pytest.fixture
def ctx():
    return {}