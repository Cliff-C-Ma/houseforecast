"""CT-ML-01 ~ CT-ML-08 + CT-SCHEMA-01：请求/响应结构与唯一契约源校验。"""
import json

import pytest
import yaml
from jsonschema import Draft202012Validator, ValidationError

from app import config, contract
from tests.conftest import CONTRACTS_DIR, F_ROW1, F_ROW6


@pytest.mark.contract
def test_CT_ML_01_single_prediction(client, validate, schemas):
    response = client.post("/predict", json=F_ROW1)
    assert response.status_code == 200, response.text
    body = response.json()
    validate(body, "PredictResponse", schemas)
    assert body["count"] == 1
    assert len(body["predictions"]) == 1
    assert body["predictions"][0]["index"] == 0
    assert body["predictions"][0]["predicted_price"] >= 0
    assert "price" not in body["predictions"][0] and "id" not in body["predictions"][0]
    assert body["model_version"] and body["schema_version"] and body["request_id"]
    assert response.headers.get("X-Request-Id") == body["request_id"]


@pytest.mark.contract
def test_CT_ML_02_batch_prediction_keeps_order(client, predict_rows, validate, schemas):
    assert len(predict_rows) == 10, "预测输入文件应为 10 行"
    response = client.post("/predict", json=predict_rows)
    assert response.status_code == 200, response.text
    body = response.json()
    validate(body, "PredictResponse", schemas)
    assert body["count"] == 10
    assert [item["index"] for item in body["predictions"]] == list(range(10))
    assert all(item["predicted_price"] >= 0 for item in body["predictions"])


@pytest.mark.contract
def test_CT_ML_03_single_and_batch_agree(client, predict_rows):
    single = client.post("/predict", json=predict_rows[0]).json()["predictions"][0]
    batch = client.post("/predict", json=predict_rows[:3]).json()["predictions"][0]
    assert single["predicted_price"] == pytest.approx(batch["predicted_price"], abs=1e-9)
    assert single["warnings"] == batch["warnings"]


@pytest.mark.contract
@pytest.mark.parametrize(
    "payload,field",
    [
        ({k: v for k, v in F_ROW1.items() if k != "square_footage"}, "square_footage"),
        ({**F_ROW1, "bedrooms": "three"}, "bedrooms"),
        ({**F_ROW1, "bathrooms": 1.7}, "bathrooms"),
        ({**F_ROW1, "lot_size": -1}, "lot_size"),
    ],
)
def test_CT_ML_04_invalid_payload_is_422_and_locates_field(client, payload, field, validate, schemas):
    response = client.post("/predict", json=payload)
    assert response.status_code == 422, response.text
    body = response.json()
    validate(body, "ErrorResponse", schemas)
    assert body["error"]["code"] == "VALIDATION_ERROR"
    assert any(field in detail["field"] for detail in body["error"]["details"]), body


@pytest.mark.contract
def test_CT_ML_04_nan_is_rejected(client, validate, schemas):
    """httpx 的 json= 严格拒绝 NaN，因此用原始 JSON 正文发送 NaN 字面量，验证服务端 allow_inf_nan=False。"""
    raw = json.dumps(F_ROW1).replace('"school_rating": 7.6', '"school_rating": NaN')
    response = client.post("/predict", content=raw, headers={"Content-Type": "application/json"})
    assert response.status_code == 422, response.text
    body = response.json()
    validate(body, "ErrorResponse", schemas)
    assert any("school_rating" in detail["field"] for detail in body["error"]["details"]), body


@pytest.mark.contract
def test_CT_ML_04b_batch_limit_returns_413(client, monkeypatch, predict_rows):
    monkeypatch.setattr(config.settings, "max_batch_size", 2)
    response = client.post("/predict", json=predict_rows[:3])
    assert response.status_code == 413
    assert response.json()["error"]["code"] == "BATCH_TOO_LARGE"


@pytest.mark.contract
def test_CT_ML_05_extrapolation_is_allowed_with_warnings(client, validate, schemas):
    response = client.post("/predict", json=F_ROW6)
    assert response.status_code == 200, response.text
    body = response.json()
    validate(body, "PredictResponse", schemas)
    warnings = body["predictions"][0]["warnings"]
    assert len(warnings) >= 2, "第 6 行的 year_built / school_rating 两处外推都要提示"
    text = " ".join(warnings)
    for field in ("year_built", "school_rating"):
        assert field in text
    assert "外推" in text


@pytest.mark.contract
def test_CT_ML_05b_distance_extrapolation_uses_row8(client):
    """distance=2.0 低于训练下界 2.1 出现在测试集第 8 行，不在第 6 行；三处外推分布在两行。"""
    from tests.conftest import F_ROW8

    response = client.post("/predict", json=F_ROW8)
    assert response.status_code == 200, response.text
    warnings = response.json()["predictions"][0]["warnings"]
    assert any("distance_to_city_center" in item and "外推" in item for item in warnings), warnings


@pytest.mark.contract
def test_CT_ML_06_model_info(client, validate, schemas):
    response = client.get("/model-info")
    assert response.status_code == 200, response.text
    body = response.json()
    validate(body, "ModelInfoResponse", schemas)
    assert [c["name"] for c in body["coefficients"]] == contract.FEATURE_ORDER
    assert len(body["coefficients"]) == 7
    assert isinstance(body["intercept"], float)
    assert body["training_samples"] == 50
    for key in ("r2", "rmse", "mae", "evaluation"):
        assert key in body["metrics"]
    assert body["coefficient_disclaimer"]


@pytest.mark.contract
def test_CT_ML_07_health(client, validate, schemas):
    response = client.get("/health")
    assert response.status_code == 200, response.text
    body = response.json()
    validate(body, "HealthResponse", schemas)
    assert body["model_loaded"] is True
    assert body["feature_count"] == 7
    assert body["schema_version"]


@pytest.mark.contract
def test_CT_ML_08_openapi_matches_contract_and_swagger_is_reachable(client):
    spec = yaml.safe_load((CONTRACTS_DIR / "openapi" / "ml-model.yaml").read_text(encoding="utf-8"))
    generated = client.get("/openapi.json").json()
    assert generated["info"]["title"] == spec["info"]["title"]
    assert set(generated["paths"]) == set(spec["paths"]) == {"/predict", "/model-info", "/health"}
    example = spec["paths"]["/predict"]["post"]["requestBody"]["content"]["application/json"]["examples"]["single"]["value"]
    assert example == F_ROW1, "Swagger 现场演示示例必须取自测试集第 1 行"
    house_schema = generated["components"]["schemas"]["HouseFeatures"]
    assert house_schema.get("example") == example
    assert set(house_schema["required"]) == set(F_ROW1)
    assert client.get("/docs").status_code == 200


@pytest.mark.contract
def test_CT_SCHEMA_01_contract_is_single_source_of_truth(schemas):
    features = schemas["features"]
    validator = Draft202012Validator(features)
    validator.validate(F_ROW1)
    validator.validate(F_ROW6)
    assert features["x-feature-order"] == list(validator.schema["required"])
    with pytest.raises(ValidationError):
        validator.validate({**F_ROW1, "id": 1})
    with pytest.raises(ValidationError):
        validator.validate({**F_ROW1, "price": 200000})
    with pytest.raises(ValidationError):
        validator.validate({**F_ROW1, "bathrooms": 1.7})
    contract.assert_matches_pydantic()


@pytest.mark.contract
def test_CT_ML_04c_empty_batch_is_422(client):
    response = client.post("/predict", json=[])
    assert response.status_code == 422
    assert response.json()["error"]["code"] == "VALIDATION_ERROR"


@pytest.mark.contract
def test_CT_ML_07b_missing_model_yields_structured_503(client, monkeypatch):
    from app.main import registry

    monkeypatch.setattr(registry, "payload", None)
    monkeypatch.setattr(registry, "load_error", "simulated missing artifacts")
    assert client.get("/health").status_code == 503
    info = client.get("/model-info")
    assert info.status_code == 503
    assert info.json()["error"]["code"] == "MODEL_NOT_READY"
    prediction = client.post("/predict", json=F_ROW1)
    assert prediction.status_code == 503
    assert prediction.json()["error"]["code"] == "MODEL_NOT_READY"
