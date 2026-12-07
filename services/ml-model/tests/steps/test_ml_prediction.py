"""BDD-ML-01~05：把 tests/features/ml_prediction.feature 的 5 个场景接到 TestClient。"""
import pytest
from pytest_bdd import given, parsers, scenarios, then, when

from app import contract
from tests.conftest import DOCS_DIR, F_FIELDS, F_ROW1, FEATURE_PATH, read_csv_dicts, typed

scenarios(str(FEATURE_PATH))


def parse_features(text):
    values = [part.strip() for part in text.split(",")]
    assert len(values) == 7
    return {
        "square_footage": int(values[0]),
        "bedrooms": int(values[1]),
        "bathrooms": float(values[2]),
        "year_built": int(values[3]),
        "lot_size": int(values[4]),
        "distance_to_city_center": float(values[5]),
        "school_rating": float(values[6]),
    }


INVALID_CASES = {
    "缺少 square_footage": {k: v for k, v in F_ROW1.items() if k != "square_footage"},
    "bedrooms 为 three": {**F_ROW1, "bedrooms": "three"},
    "bathrooms 为 1.7": {**F_ROW1, "bathrooms": 1.7},
    "lot_size 为 -1": {**F_ROW1, "lot_size": -1},
}


@given("模型服务健康且已加载模型产物")
def service_ready(client):
    response = client.get("/health")
    assert response.status_code == 200
    assert response.json()["model_loaded"] is True


@when(parsers.parse('以特征 "{features}" 调用 POST /predict'))
def single_predict(client, ctx, features):
    ctx["response"] = client.post("/predict", json=parse_features(features))


@when(parsers.parse('以 "{features}" 调用 POST /predict'))
def extrapolated_predict(client, ctx, features):
    ctx["response"] = client.post("/predict", json=parse_features(features))


@when(parsers.parse('用 TestDataForPrediction.csv 的前 "{rows}" 行调用 POST /predict'))
def batch_predict(client, ctx, rows):
    all_rows = [typed(row) for row in read_csv_dicts(DOCS_DIR / "TestDataForPrediction.csv")]
    ctx["response"] = client.post("/predict", json=all_rows[: int(rows)])
    ctx["rows"] = int(rows)


@when(parsers.parse('提交 "{case}" 的请求'))
def invalid_payload(client, ctx, case):
    ctx["response"] = client.post("/predict", json=INVALID_CASES[case.strip()])
    ctx["case"] = case.strip()


@when("调用 GET /model-info")
def get_model_info(client, ctx):
    ctx["response"] = client.get("/model-info")


@then("响应状态为 200")
def status_200(ctx):
    assert ctx["response"].status_code == 200, ctx["response"].text


@then(parsers.parse("返回 1 条预测且 predicted_price 为非负数"))
def one_non_negative_prediction(ctx):
    body = ctx["response"].json()
    assert body["count"] == 1
    assert len(body["predictions"]) == 1
    assert body["predictions"][0]["predicted_price"] >= 0


@then(parsers.parse('响应中不含字段 "{first}" 与 "{second}"'))
def no_train_only_columns(ctx, first, second):
    item = ctx["response"].json()["predictions"][0]
    assert first not in item and second not in item


@then(parsers.parse('返回 "{rows}" 条预测且索引与输入顺序一一对应'))
def batch_order(ctx, rows):
    body = ctx["response"].json()
    assert body["count"] == int(rows)
    assert [item["index"] for item in body["predictions"]] == list(range(int(rows)))


@then("响应包含说明超出训练范围的 warning")
def extrapolation_warning(ctx):
    warnings = ctx["response"].json()["predictions"][0]["warnings"]
    assert warnings
    assert "外推" in " ".join(warnings)


@then(parsers.parse('响应状态为 422 且错误信息包含字段 "{field}"'))
def validation_error_locates_field(ctx, field):
    response = ctx["response"]
    assert response.status_code == 422, response.text
    details = response.json()["error"]["details"]
    assert any(field in detail["field"] for detail in details), details


@then("coefficients 含 7 项且顺序与 feature_schema 一致")
def coefficients_order(ctx):
    body = ctx["response"].json()
    assert len(body["coefficients"]) == 7
    assert [item["name"] for item in body["coefficients"]] == contract.FEATURE_ORDER


@then("metrics 含 r2、rmse、mae 与评估口径")
def metrics_scope(ctx):
    metrics = ctx["response"].json()["metrics"]
    for key in ("r2", "rmse", "mae", "evaluation"):
        assert key in metrics


@then("训练样本数为 50")
def training_samples(ctx):
    assert ctx["response"].json()["training_samples"] == 50
