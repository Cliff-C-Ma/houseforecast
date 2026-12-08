"""补充错误路径的 IT —— 让覆盖率 > 90%。"""
from __future__ import annotations

import pytest
import respx
import httpx


@pytest.mark.integration
class TestErrorPaths:

    def test_submit_500_maps_to_502(self, client, respx_mock):
        respx_mock.post("http://ml-model:8000/predict").respond(
            json={"error": "internal"}, status_code=500
        )
        resp = client.post("/api/submit", json={
            "square_footage": 1550, "bedrooms": 3, "bathrooms": 2.0, "year_built": 1997,
            "lot_size": 6800, "distance_to_city_center": 4.1, "school_rating": 7.6,
        })
        assert resp.status_code == 502

    def test_batch_500_maps_to_502(self, client, respx_mock):
        respx_mock.post("http://ml-model:8000/predict").respond(
            json={"error": "internal"}, status_code=500
        )
        resp = client.post("/api/batch-submit", json=[
            {"square_footage": 1550, "bedrooms": 3, "bathrooms": 2.0, "year_built": 1997,
             "lot_size": 6800, "distance_to_city_center": 4.1, "school_rating": 7.6},
        ])
        assert resp.status_code == 502

    def test_compare_with_live_when_ml_down(self, client, ml_mock, respx_mock):
        rid = client.post("/api/submit", json={
            "square_footage": 1550, "bedrooms": 3, "bathrooms": 2.0, "year_built": 1997,
            "lot_size": 6800, "distance_to_city_center": 4.1, "school_rating": 7.6,
        }).json()["record_id"]
        respx_mock.post("http://ml-model:8000/predict").respond(
            json={"error": "down"}, status_code=503
        )
        resp = client.post("/api/compare", json={
            "record_ids": [rid],
            "live_features": [{
                "square_footage": 2000, "bedrooms": 4, "bathrooms": 2.0, "year_built": 2005,
                "lot_size": 8000, "distance_to_city_center": 3.0, "school_rating": 8.0,
            }],
        })
        assert resp.status_code == 502

    def test_health_when_ml_unreachable(self, client, respx_mock):
        respx_mock.post("http://ml-model:8000/predict").respond(
            json={"count": 1, "predictions": [{"index": 0, "predicted_price": 250000, "warnings": []}],
                  "model_version": "1.0", "schema_version": "1.0", "request_id": "x"},
            status_code=200,
        )
        respx_mock.get("http://ml-model:8000/health").respond(status_code=503)
        resp = client.get("/health")
        body = resp.json()
        assert body["ml_model_status"] == "unreachable"
        assert body["status"] == "degraded"

    def test_health_when_ml_unreachable_exception(self, client, respx_mock):
        respx_mock.post("http://ml-model:8000/predict").respond(
            json={"count": 1, "predictions": [{"index": 0, "predicted_price": 250000, "warnings": []}],
                  "model_version": "1.0", "schema_version": "1.0", "request_id": "x"},
            status_code=200,
        )
        respx_mock.get("http://ml-model:8000/health").side_effect = Exception("boom")
        resp = client.get("/health")
        body = resp.json()
        assert body["ml_model_status"] == "unreachable"
        assert body["status"] == "degraded"

    def test_invalid_payload_triggers_validation_error(self, client, ml_mock):
        resp = client.post("/api/submit", json={"square_footage": -5})
        assert resp.status_code == 422
        body = resp.json()
        assert body["error"]["code"] == "VALIDATION_ERROR"
        assert any("square_footage" in d["field"] for d in body["error"]["details"])

    def test_compare_partial_not_found(self, client, ml_mock):
        resp = client.post("/api/compare", json={
            "record_ids": ["00000000-0000-0000-0000-000000000000"]
        })
        assert resp.status_code == 404

    def test_ml_timeout_is_504(self, client, respx_mock):
        respx_mock.post("http://ml-model:8000/predict").side_effect = httpx.TimeoutException("timeout")
        resp = client.post("/api/submit", json={
            "square_footage": 1550, "bedrooms": 3, "bathrooms": 2.0, "year_built": 1997,
            "lot_size": 6800, "distance_to_city_center": 4.1, "school_rating": 7.6,
        })
        assert resp.status_code == 504
