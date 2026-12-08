"""UT-PY-* 单元测试。"""
from __future__ import annotations

import uuid

import pytest

from app.schemas import CompareRequest, SubmitRequest
from app.db.sqlite_store import SQLiteHistoryStore


class TestUTPY01_PydanticRequestModel:
    """UT-PY-01：Pydantic 请求模型同源 features.schema.json，7 字段、拒绝 id/price、bathrooms 半档。"""

    @pytest.mark.unit
    def test_seven_fields_in_correct_order(self):
        fields = list(SubmitRequest.model_fields.keys())
        assert fields == [
            "square_footage", "bedrooms", "bathrooms", "year_built",
            "lot_size", "distance_to_city_center", "school_rating",
        ]

    @pytest.mark.unit
    def test_rejects_id_and_price(self):
        data = {**F_ROW1, "id": 1, "price": 300000}
        with pytest.raises(Exception):
            SubmitRequest(**data)

    @pytest.mark.unit
    def test_bathrooms_only_half_steps(self):
        from pydantic import ValidationError

        with pytest.raises(ValidationError):
            SubmitRequest(**{**F_ROW1, "bathrooms": 1.7})

    @pytest.mark.unit
    def test_accepts_valid_row(self):
        req = SubmitRequest(**F_ROW1)
        assert req.square_footage == 1550
        assert req.bathrooms == 2.0


F_ROW1 = {
    "square_footage": 1550, "bedrooms": 3, "bathrooms": 2.0, "year_built": 1997,
    "lot_size": 6800, "distance_to_city_center": 4.1, "school_rating": 7.6,
}


class TestUTPY02_SubmitProcessing:
    """UT-PY-02：提交处理 —— 剔除无关字段、保留原始顺序。"""

    @pytest.mark.unit
    def test_strip_unknown_fields_before_forward(self):
        from app.services.submit_service import strip_forwards_payload

        dirty = {**F_ROW1, "extra_field": "should_be_removed"}
        clean = strip_forwards_payload(dirty)
        assert "extra_field" not in clean
        assert list(clean.keys()) == list(F_ROW1.keys())


class TestUTPY03_SQLiteHistoryStorage:
    """UT-PY-03：SQLite 历史存储 —— 写入、按时间倒序、删除。"""

    @pytest.fixture
    def store(self, tmp_path):
        return SQLiteHistoryStore(tmp_path / "history.db")

    @pytest.mark.unit
    def test_write_and_list_returns_desc_order(self, store):
        rid1 = store.write(features=F_ROW1, predicted_price=250000.0, warnings=[])
        rid2 = store.write(features={**F_ROW1, "square_footage": 2000}, predicted_price=300000.0, warnings=[])
        records = store.list(limit=50)
        assert len(records) == 2
        assert records[0].record_id == rid2
        assert records[1].record_id == rid1
        assert records[0].predicted_price == 300000.0

    @pytest.mark.unit
    def test_delete_removes_record(self, store):
        rid = store.write(features=F_ROW1, predicted_price=250000.0, warnings=[])
        store.delete(rid)
        assert store.get(rid) is None

    @pytest.mark.unit
    def test_get_nonexistent_returns_none(self, store):
        assert store.get(uuid.uuid4()) is None


class TestUTPY04_CompareAggregation:
    """UT-PY-04：对比聚合 —— 按字段对齐，缺失字段不抛异常。"""

    @pytest.mark.unit
    def test_aligns_rows_to_feature_order(self):
        from app.services.compare_service import align_rows_to_feature_order

        row_a = {name: float(i) for i, name in enumerate(F_ROW1.keys())}
        row_b = {name: float(i * 2) for i, name in enumerate(F_ROW1.keys())}
        aligned = align_rows_to_feature_order([row_a, row_b])
        feature_order = list(F_ROW1.keys())
        for row in aligned:
            assert list(row["features"].keys()) == feature_order


class TestUTPY05_ErrorMapping:
    """UT-PY-05：错误映射 —— ml-model 422 / 500 / 超时 → 稳定错误对象。"""

    @pytest.mark.unit
    def test_map_model_unavailable(self):
        from app.clients.ml_client import classify_model_error

        error = classify_model_error(status=None, error_type="connection")
        assert error["code"] == "MODEL_UNAVAILABLE"

    @pytest.mark.unit
    def test_map_model_timeout(self):
        from app.clients.ml_client import classify_model_error

        error = classify_model_error(status=None, error_type="timeout")
        assert error["code"] == "MODEL_TIMEOUT"

    @pytest.mark.unit
    def test_map_model_500(self):
        from app.clients.ml_client import classify_model_error

        error = classify_model_error(status=500, error_type="http")
        assert error["code"] == "MODEL_UNAVAILABLE"