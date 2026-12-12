"""阶段 1 共享夹具：全部取自 docs/ 下的实测数据，不在测试里臆造数值。"""
import csv
import json
import sys
from pathlib import Path

import pytest
from jsonschema import Draft202012Validator

SERVICE_ROOT = Path(__file__).resolve().parents[1]
REPO_ROOT = SERVICE_ROOT.parents[1]
sys.path.insert(0, str(SERVICE_ROOT))

DOCS_DIR = REPO_ROOT / "docs"
CONTRACTS_DIR = REPO_ROOT / "contracts"
FEATURE_PATH = SERVICE_ROOT / "tests" / "features" / "ml_prediction.feature"
ARTIFACTS_DIR = SERVICE_ROOT / "artifacts"

F_FIELDS = [
    "square_footage",
    "bedrooms",
    "bathrooms",
    "year_built",
    "lot_size",
    "distance_to_city_center",
    "school_rating",
]
INT_FIELDS = {"square_footage", "bedrooms", "year_built", "lot_size", "id", "price"}

F_ROW1 = {
    "square_footage": 1550,
    "bedrooms": 3,
    "bathrooms": 2.0,
    "year_built": 1997,
    "lot_size": 6800,
    "distance_to_city_center": 4.1,
    "school_rating": 7.6,
}
F_ROW6 = {
    "square_footage": 2300,
    "bedrooms": 4,
    "bathrooms": 3.0,
    "year_built": 2013,
    "lot_size": 10300,
    "distance_to_city_center": 8.0,
    "school_rating": 9.2,
}
F_ROW8 = {
    "square_footage": 1020,
    "bedrooms": 2,
    "bathrooms": 1.0,
    "year_built": 1979,
    "lot_size": 4400,
    "distance_to_city_center": 2.0,
    "school_rating": 6.5,
}


def read_csv_dicts(path):
    with open(path, encoding="utf-8-sig", newline="") as fh:
        return list(csv.DictReader(fh))


def typed(row):
    """CSV 读出来全是字符串；按字段转成接口需要的 int / float。"""
    out = {}
    for key, value in row.items():
        out[key] = int(value) if key in INT_FIELDS else float(value)
    return out


@pytest.fixture(scope="session")
def predict_rows():
    return [typed(row) for row in read_csv_dicts(DOCS_DIR / "TestDataForPrediction.csv")]


@pytest.fixture(scope="session")
def train_rows():
    return [typed(row) for row in read_csv_dicts(DOCS_DIR / "HousePriceDataset.csv")]


@pytest.fixture(scope="session")
def schemas():
    """把 features.schema.json 内联进 api.schema.json，避免 jsonschema 解析远程 $ref。"""
    features = json.loads((CONTRACTS_DIR / "schemas" / "features.schema.json").read_text(encoding="utf-8"))
    raw = json.loads((CONTRACTS_DIR / "schemas" / "api.schema.json").read_text(encoding="utf-8"))
    raw["$defs"].pop("HouseFeatures", None)
    merged = json.loads(json.dumps(raw).replace('"features.schema.json"', '"#/$defs/HouseFeatures"'))
    merged["$defs"]["HouseFeatures"] = features
    return {"merged": merged, "features": features}


@pytest.fixture(scope="session")
def validate():
    def _validate(instance, def_name, schemas_fixture):
        defs = schemas_fixture["merged"]["$defs"]
        schema = {**defs[def_name], "$defs": defs}
        Draft202012Validator(schema).validate(instance)

    return _validate


@pytest.fixture(scope="session")
def client():
    from fastapi.testclient import TestClient
    from app.main import app

    with TestClient(app) as test_client:
        yield test_client


@pytest.fixture
def ctx():
    return {}