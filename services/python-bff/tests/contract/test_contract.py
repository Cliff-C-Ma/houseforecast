"""CT-PY-* 契约测试 —— schema 同源、HTTP 响应结构符合 python-bff.schema.json。"""
from __future__ import annotations

import pytest


class TestCTPY01_SchemaHomology:
    """CT-PY-01：BFF ↔ ML 契约同源 —— SubmitRequest 的字段/范围/顺序与 features.schema.json 一致。"""

    @pytest.mark.contract
    def test_submit_request_matches_features_schema(self, features_schema):
        from app.schemas import SubmitRequest

        req_fields = list(SubmitRequest.model_fields.keys())
        contract_order = features_schema["x-feature-order"]
        assert req_fields == contract_order

    @pytest.mark.contract
    def test_batch_item_same_feature_shape(self, features_schema):
        from app.schemas import BatchSubmitItem

        item_fields = list(BatchSubmitItem.model_fields.keys())
        contract_order = features_schema["x-feature-order"]
        assert item_fields == contract_order


class TestCTPY02_ResponsesMatchSchema:
    """CT-PY-02：HTTP 响应结构符合 python-bff.schema.json 的 $defs。"""

    @pytest.mark.contract
    def test_submit_response_validates_against_schema(self, client, ml_mock, validate):
        resp = client.post("/api/submit", json={
            "square_footage": 1550, "bedrooms": 3, "bathrooms": 2.0, "year_built": 1997,
            "lot_size": 6800, "distance_to_city_center": 4.1, "school_rating": 7.6,
        })
        assert resp.status_code == 200
        validate(resp.json(), "EstimationResult")

    @pytest.mark.contract
    def test_history_list_validates_against_schema(self, client, ml_mock, validate):
        client.post("/api/submit", json={
            "square_footage": 1550, "bedrooms": 3, "bathrooms": 2.0, "year_built": 1997,
            "lot_size": 6800, "distance_to_city_center": 4.1, "school_rating": 7.6,
        })
        resp = client.get("/api/history")
        assert resp.status_code == 200
        validate(resp.json(), "HistoryListResponse")

    @pytest.mark.contract
    def test_compare_response_validates_against_schema(self, client, ml_mock, validate):
        sub = client.post("/api/submit", json={
            "square_footage": 1550, "bedrooms": 3, "bathrooms": 2.0, "year_built": 1997,
            "lot_size": 6800, "distance_to_city_center": 4.1, "school_rating": 7.6,
        }).json()
        resp = client.post("/api/compare", json={"record_ids": [sub["record_id"]]})
        assert resp.status_code == 200
        validate(resp.json(), "CompareResponse")


class TestCTPY03_EndpointsRegistered:
    """CT-PY-03：关键路由必须在 OpenAPI schema 中注册 —— 防止代码更新后忘记 include_router。"""

    EXPECTED_PATHS = {
        "/api/submit": "POST",
        "/api/batch-submit": "POST",
        "/api/history": "GET",
        "/api/compare": "POST",
        "/api/model-info": "GET",
        "/api/diagnostics": "GET",
        "/health": "GET",
    }

    @pytest.mark.contract
    def test_all_key_endpoints_present_in_openapi(self, client):
        from app.main import app
        openapi = app.openapi()
        paths = openapi.get("paths", {})
        for ep, method in self.EXPECTED_PATHS.items():
            assert ep in paths, f"OpenAPI 缺少 {ep} —— 路由是否已 include_router？"
            assert method.lower() in paths[ep], f"{ep} 缺少 {method} 方法"

    @pytest.mark.contract
    def test_model_info_proxy_returns_upstream_payload(self, client, respx_mock):
        import httpx

        respx_mock.get("http://ml-model:8000/model-info").return_value = httpx.Response(200, json={
            "model_version": "1.2.0",
            "schema_version": "1.0.0",
            "model_type": "Ridge",
            "coefficients": [{"name": "sqft", "value": 1.0, "original_scale_value": 100.0}],
            "metrics": {"r2": 0.9, "rmse": 1000, "mae": 800},
            "training_samples": 50,
        })
        resp = client.get("/api/model-info")
        assert resp.status_code == 200
        body = resp.json()
        assert body["model_type"] == "Ridge"
        assert len(body["coefficients"]) == 1
        assert body["metrics"]["r2"] == 0.9


class TestDiagnosticsEndpoint:
    """GET /api/diagnostics —— 聚合探活下游服务状态。"""

    @pytest.mark.contract
    def test_all_upstream_ok(self, client, respx_mock):
        import httpx
        respx_mock.get("http://ml-model:8000/health").return_value = httpx.Response(200, json={
            "status": "ok", "model_loaded": True, "model_version": "1.0.0",
        })
        respx_mock.get("http://java-market:8080/health").return_value = httpx.Response(200, json={
            "status": "ok", "dataset_loaded": True, "dataset_row_count": 50,
        })
        resp = client.get("/api/diagnostics")
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "ok"
        assert len(body["services"]) == 2
        names = {s["name"] for s in body["services"]}
        assert names == {"ml-model", "java-market"}
        for svc in body["services"]:
            assert svc["status"] == "ok"
            assert svc["http_status"] == 200
            assert isinstance(svc["latency_ms"], float)

    @pytest.mark.contract
    def test_one_downstream_unreachable(self, client, respx_mock):
        import httpx
        respx_mock.get("http://ml-model:8000/health").return_value = httpx.Response(200, json={
            "status": "ok", "model_loaded": True,
        })
        respx_mock.get("http://java-market:8080/health").side_effect = httpx.ConnectError("boom")
        resp = client.get("/api/diagnostics")
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "degraded"
        market = next(s for s in body["services"] if s["name"] == "java-market")
        assert market["status"] == "unreachable"
        assert market["http_status"] is None

    @pytest.mark.contract
    def test_both_downstream_fail(self, client, respx_mock):
        import httpx
        respx_mock.get("http://ml-model:8000/health").side_effect = httpx.ConnectError("down")
        respx_mock.get("http://java-market:8080/health").side_effect = httpx.ConnectError("down")
        resp = client.get("/api/diagnostics")
        assert resp.status_code == 200
        body = resp.json()
        assert body["status"] == "unavailable"