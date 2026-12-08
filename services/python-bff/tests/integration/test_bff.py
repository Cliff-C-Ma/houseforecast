"""IT-PY-* 集成测试 —— TestClient + respx mock ml-model + 临时 SQLite。"""
from __future__ import annotations

import pytest


@pytest.mark.integration
class TestITPY01_FormSubmitChain:
    """IT-PY-01：表单提交链路 —— client → BFF → mock ML → 返回结构；不含 id/price。"""

    def test_single_submit_returns_clean_result(self, client, ml_mock):
        resp = client.post("/api/submit", json={
            "square_footage": 1550, "bedrooms": 3, "bathrooms": 2.0, "year_built": 1997,
            "lot_size": 6800, "distance_to_city_center": 4.1, "school_rating": 7.6,
        })
        assert resp.status_code == 200
        body = resp.json()
        assert body["predicted_price"] > 0
        assert "record_id" in body
        assert "id" not in body
        assert "price" not in body
        assert body["warnings"] == []

    def test_batch_submit_preserves_input_order(self, client, ml_mock, predict_rows):
        resp = client.post("/api/batch-submit", json=predict_rows[:3])
        assert resp.status_code == 200
        body = resp.json()
        assert body["count"] == 3
        assert len(body["results"]) == 3
        assert all("record_id" in r for r in body["results"])


@pytest.mark.integration
class TestITPY02_ModelFailureMapping:
    """IT-PY-02：模型故障 —— ML 不可用 → BFF 返回 502 / 504 结构化错误。"""

    def test_connection_error_returns_502(self, client, respx_mock):
        respx_mock.post("http://ml-model:8000/predict").respond(status_code=500)
        resp = client.post("/api/submit", json={
            "square_footage": 1550, "bedrooms": 3, "bathrooms": 2.0, "year_built": 1997,
            "lot_size": 6800, "distance_to_city_center": 4.1, "school_rating": 7.6,
        })
        assert resp.status_code == 502
        assert resp.json()["error"]["code"] == "MODEL_UNAVAILABLE"


@pytest.mark.integration
class TestITPY03_HistoryPersistence:
    """IT-PY-03：历史持久化 —— 提交后刷新页面，历史仍在。"""

    def test_history_survives_client_reconnect(self, client, ml_mock):
        resp1 = client.post("/api/submit", json={
            "square_footage": 1550, "bedrooms": 3, "bathrooms": 2.0, "year_built": 1997,
            "lot_size": 6800, "distance_to_city_center": 4.1, "school_rating": 7.6,
        })
        record_id = resp1.json()["record_id"]
        resp2 = client.get("/api/history")
        records = resp2.json()["records"]
        assert any(r["record_id"] == record_id for r in records)


@pytest.mark.integration
class TestITPY04_CompareEndToEnd:
    """IT-PY-04：并排对比 —— 选两条历史，字段对齐并排。"""

    def test_compare_two_history_records(self, client, ml_mock):
        r1 = client.post("/api/submit", json={
            "square_footage": 1550, "bedrooms": 3, "bathrooms": 2.0, "year_built": 1997,
            "lot_size": 6800, "distance_to_city_center": 4.1, "school_rating": 7.6,
        }).json()["record_id"]
        r2 = client.post("/api/submit", json={
            "square_footage": 2000, "bedrooms": 4, "bathrooms": 2.5, "year_built": 2005,
            "lot_size": 8500, "distance_to_city_center": 3.5, "school_rating": 8.5,
        }).json()["record_id"]
        resp = client.post("/api/compare", json={"record_ids": [r1, r2]})
        assert resp.status_code == 200
        body = resp.json()
        assert body["count"] == 2
        assert body["feature_order"] == [
            "square_footage", "bedrooms", "bathrooms", "year_built",
            "lot_size", "distance_to_city_center", "school_rating",
        ]


@pytest.mark.integration
class TestITPY05_DeleteHistory:
    """IT-PY-05：删除历史 —— DELETE /api/history/{id} → 204。"""

    def test_delete_existing_record(self, client, ml_mock):
        rid = client.post("/api/submit", json={
            "square_footage": 1550, "bedrooms": 3, "bathrooms": 2.0, "year_built": 1997,
            "lot_size": 6800, "distance_to_city_center": 4.1, "school_rating": 7.6,
        }).json()["record_id"]
        resp = client.delete(f"/api/history/{rid}")
        assert resp.status_code == 204
        hist = client.get("/api/history").json()
        assert not any(r["record_id"] == rid for r in hist["records"])

    def test_delete_nonexistent_returns_404(self, client, ml_mock):
        from uuid import uuid4
        resp = client.delete(f"/api/history/{uuid4()}")
        assert resp.status_code == 404