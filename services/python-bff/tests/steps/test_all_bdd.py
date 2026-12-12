"""pytest-bdd step definitions —— estimator.feature + failure_and_ops.feature。"""
from __future__ import annotations

import csv
import json
from pathlib import Path

import pytest
from pytest_bdd import given, scenarios, then, when, parsers
from fastapi.testclient import TestClient

SERVICE_ROOT = Path(__file__).resolve().parents[2]
REPO_ROOT = Path(__file__).resolve().parents[4]

scenarios(str(SERVICE_ROOT / "tests" / "features" / "estimator.feature"))
scenarios(str(SERVICE_ROOT / "tests" / "features" / "failure_and_ops.feature"))

F_ROW1 = {
    "square_footage": 1550, "bedrooms": 3, "bathrooms": 2.0, "year_built": 1997,
    "lot_size": 6800, "distance_to_city_center": 4.1, "school_rating": 7.6,
}
INT_FIELDS = {"square_footage", "bedrooms", "year_built", "lot_size", "id", "price"}


def _make_fake_ml_class(n_preds=1):
    class FakeML:
        predict_url = "http://ml-model:8000/predict"
        def predict(self, features_list):
            payload = features_list if isinstance(features_list, list) else [features_list]
            preds = [{"index": i, "predicted_price": 250000.0 + i * 1000, "warnings": []} for i in range(len(payload))]
            return 200, {"count": len(preds), "predictions": preds, "model_version": "1.0.0", "schema_version": "1.0.0", "request_id": "test"}
        def predict_batch(self, features_list):
            preds = [{"index": i, "predicted_price": 250000.0 + i * 1000, "warnings": []} for i in range(len(features_list))]
            return 200, {"count": len(preds), "predictions": preds, "model_version": "1.0.0", "schema_version": "1.0.0", "request_id": "test"}
        def health(self):
            return "ok", "1.0.0", "1.0.0"
        def model_info(self):
            info = {
                "model_version": "1.0.0",
                "schema_version": "1.0.0",
                "model_type": "Ridge",
                "feature_order": ["square_footage", "bedrooms", "bathrooms", "year_built", "lot_size", "distance_to_city_center", "school_rating"],
                "coefficients": [
                    {"name": n, "value": 0.1, "original_scale_value": 100.0} for n in
                    ["square_footage", "bedrooms", "bathrooms", "year_built", "lot_size", "distance_to_city_center", "school_rating"]
                ],
                "intercept": 0.0,
                "intercept_original_scale": -285000.0,
                "metrics": {"r2": 0.98, "rmse": 10000, "mae": 8000, "evaluation": "GroupKFold(5)"},
                "training_samples": 50,
                "training_source": "docs/HousePriceDataset.csv",
                "coefficient_disclaimer": "test",
                "count": 7,
            }
            return 200, info
    return FakeML


def _make_bad_ml_class():
    class BadML:
        predict_url = "http://ml-model:8000/predict"
        def predict(self, features_list):
            raise ConnectionError("ml-model down")
        def predict_batch(self, features_list):
            raise ConnectionError("ml-model down")
        def health(self):
            return "unreachable", None, None
        def model_info(self):
            return None, {"error": {"code": "MODEL_UNAVAILABLE", "message": "ml-model down"}}
    return BadML


@pytest.fixture
def last_response():
    return {"resp": None}


def _parse_feature_string(text: str) -> dict:
    values = [float(v) for v in text.split(",")]
    keys = [
        "square_footage", "bedrooms", "bathrooms", "year_built",
        "lot_size", "distance_to_city_center", "school_rating",
    ]
    return {
        k: int(v) if k in INT_FIELDS or k == "bathrooms" else v
        for k, v in zip(keys, values)
    }


def _run_testdata_rows(n: int):
    with open(REPO_ROOT / "docs" / "TestDataForPrediction.csv", encoding="utf-8-sig", newline="") as fh:
        rows = list(csv.DictReader(fh))[:n]
    typed = []
    for row in rows:
        item = {}
        for k, v in row.items():
            item[k] = int(v) if k in INT_FIELDS else float(v)
        typed.append(item)
    return typed


# =============================================================
# GIVEN
# =============================================================

@given(parsers.parse('python-bff 监听 "{url}" 且下游 ml-model 健康'), target_fixture="bff_client")
def _bff_healthy(url, tmp_path, monkeypatch):
    monkeypatch.setenv("PYTHON_BFF_DB_PATH", str(tmp_path / "history.db"))
    monkeypatch.setattr("app.main.MLClient", _make_fake_ml_class())
    from app.main import app
    with TestClient(app) as c:
        yield c


@given(parsers.parse('ml-model 不可用'), target_fixture="bff_client")
def _ml_unavailable(tmp_path, monkeypatch):
    monkeypatch.setenv("PYTHON_BFF_DB_PATH", str(tmp_path / "history.db"))
    monkeypatch.setattr("app.main.MLClient", _make_bad_ml_class())
    from app.main import app
    with TestClient(app) as c:
        yield c


@given(parsers.parse('历史记录中已有两条估算'), target_fixture="compare_ids")
def _two_history_records(tmp_path, monkeypatch):
    monkeypatch.setenv("PYTHON_BFF_DB_PATH", str(tmp_path / "history.db"))
    monkeypatch.setattr("app.main.MLClient", _make_fake_ml_class())
    from app.main import app
    with TestClient(app) as c:
        r1 = c.post("/api/submit", json=F_ROW1).json()["record_id"]
        r2 = c.post("/api/submit", json={**F_ROW1, "square_footage": 2000}).json()["record_id"]
        yield [r1, r2]


# =============================================================
# WHEN
# =============================================================

@when(parsers.parse('以特征 "{features}" 调用 POST /api/submit'))
def _submit_single(features, bff_client, last_response):
    payload = _parse_feature_string(features)
    last_response["resp"] = bff_client.post("/api/submit", json=payload)


@when(parsers.parse('以特征 "{features}" 调用 POST /api/submit'), target_fixture="submit_resp")
def _submit_single_with_resp(features, bff_client, last_response):
    payload = _parse_feature_string(features)
    resp = bff_client.post("/api/submit", json=payload)
    last_response["resp"] = resp
    return resp


@when(parsers.parse('用 TestDataForPrediction.csv 的前 "{rows}" 行调用 POST /api/batch-submit'), target_fixture="batch_resp")
def _batch_submit(rows, bff_client, last_response):
    payload = _run_testdata_rows(int(rows))
    resp = bff_client.post("/api/batch-submit", json=payload)
    last_response["resp"] = resp
    return resp


@when(parsers.parse('以 bathrooms 为 {value} 调用 POST /api/submit'), target_fixture="invalid_resp")
def _submit_invalid_bathrooms(value, bff_client, last_response):
    payload = {**F_ROW1, "bathrooms": float(value)}
    resp = bff_client.post("/api/submit", json=payload)
    last_response["resp"] = resp
    return resp


@when(parsers.parse('以合法特征调用 POST /api/submit'), target_fixture="bad_ml_resp")
def _submit_with_bad_ml(bff_client, last_response):
    resp = bff_client.post("/api/submit", json=F_ROW1)
    last_response["resp"] = resp
    return resp


@when(parsers.parse('用这两条的 record_id 调用 POST /api/compare'), target_fixture="compare_resp")
def _compare_two(compare_ids, bff_client, last_response):
    resp = bff_client.post("/api/compare", json={"record_ids": compare_ids})
    last_response["resp"] = resp
    return resp


@when(parsers.parse('调用 GET /health'), target_fixture="health_resp")
def _get_health(bff_client, last_response):
    resp = bff_client.get("/health")
    last_response["resp"] = resp
    return resp


@when(parsers.parse('调用 GET /api/model-info'), target_fixture="model_info_resp")
def _get_model_info(bff_client, last_response):
    resp = bff_client.get("/api/model-info")
    last_response["resp"] = resp
    return resp


# =============================================================
# THEN
# =============================================================

@then(parsers.parse('响应状态为 {status}'))
def _assert_status(status, last_response):
    assert last_response["resp"].status_code == int(status.split()[0])


@then(parsers.parse('返回 predicted_price 为非负数'))
def _assert_positive_price(submit_resp):
    body = submit_resp.json()
    assert body["predicted_price"] >= 0


@then(parsers.parse('返回 record_id 且格式为 UUID'))
def _assert_uuid_record_id(submit_resp):
    import uuid
    body = submit_resp.json()
    uuid.UUID(body["record_id"])


@then(parsers.parse('历史记录新增一条'))
def _assert_history_grew(bff_client):
    resp = bff_client.get("/api/history")
    assert resp.json()["count"] >= 1


@then(parsers.parse('返回 "{rows}" 条结果且顺序与输入一一对应'))
def _assert_batch_count(rows, batch_resp):
    body = batch_resp.json()
    assert body["count"] == int(rows)
    assert len(body["results"]) == int(rows)


@then(parsers.parse('每条结果都含 record_id'))
def _assert_each_has_record_id(batch_resp):
    body = batch_resp.json()
    assert all("record_id" in r for r in body["results"])


@then(parsers.parse('响应状态为 {status} 且错误信息包含字段 "{field}"'))
def _assert_422_field(status, field, invalid_resp):
    assert invalid_resp.status_code == int(status)
    text = json.dumps(invalid_resp.json())
    assert field in text


@then(parsers.parse('响应状态为 {status} 且错误码为 {code}'))
def _assert_status_and_code(status, code, bad_ml_resp):
    assert bad_ml_resp.status_code == int(status)
    body = bad_ml_resp.json()
    assert body["error"]["code"] == code


@then(parsers.parse('返回 2 行对比结果且 feature_order 与契约一致'))
def _assert_compare_shape(compare_resp):
    body = compare_resp.json()
    assert body["count"] == 2
    assert body["feature_order"] == [
        "square_footage", "bedrooms", "bathrooms", "year_built",
        "lot_size", "distance_to_city_center", "school_rating",
    ]


@then(parsers.parse('status 为 ok'))
def _assert_status_ok(health_resp):
    body = health_resp.json()
    assert body["status"] == "ok"


@then(parsers.parse('ml_model_status 为 ok'))
def _assert_health_ml_ok(health_resp):
    body = health_resp.json()
    assert body["ml_model_status"] == "ok"


@then(parsers.parse('ml_model_status 为 unreachable'))
def _assert_health_ml_bad(health_resp):
    body = health_resp.json()
    assert body["ml_model_status"] == "unreachable"


@then(parsers.parse('coefficients 含 7 项且每项有 name 和 original_scale_value'))
def _assert_coefficients_shape(model_info_resp):
    body = model_info_resp.json()
    assert len(body["coefficients"]) == 7
    for coef in body["coefficients"]:
        assert "name" in coef and "original_scale_value" in coef


@then(parsers.parse('metrics 含 r2、rmse、mae'))
def _assert_metrics_keys(model_info_resp):
    metrics = model_info_resp.json()["metrics"]
    for key in ("r2", "rmse", "mae"):
        assert key in metrics


@then(parsers.parse('model_type 为 Ridge'))
def _assert_model_type_ridge(model_info_resp):
    assert model_info_resp.json()["model_type"] == "Ridge"


@then(parsers.parse('返回错误码为 {code}'))
def _assert_error_code(code, last_response):
    body = last_response["resp"].json()
    assert body["error"]["code"] == code