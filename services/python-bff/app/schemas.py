"""Pydantic 请求/响应模型 —— 同源 features.schema.json。"""
from __future__ import annotations

from datetime import datetime
from typing import Literal

from pydantic import BaseModel, ConfigDict, Field


FEATURE_ORDER = [
    "square_footage",
    "bedrooms",
    "bathrooms",
    "year_built",
    "lot_size",
    "distance_to_city_center",
    "school_rating",
]


class HouseFeatures(BaseModel):
    model_config = ConfigDict(extra="forbid")

    square_footage: int = Field(ge=1, le=100_000)
    bedrooms: int = Field(ge=1, le=20)
    bathrooms: float = Field(ge=0.5, le=20, multiple_of=0.5)
    year_built: int = Field(ge=1800, le=2100)
    lot_size: int = Field(ge=1, le=1_000_000)
    distance_to_city_center: float = Field(ge=0.0, le=100.0)
    school_rating: float = Field(ge=0.0, le=10.0)


class SubmitRequest(HouseFeatures):
    pass


class BatchSubmitItem(HouseFeatures):
    pass


class BatchSubmitRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    items: list[BatchSubmitItem]


class EstimationResult(BaseModel):
    model_config = ConfigDict(extra="forbid")
    record_id: str
    predicted_price: float
    warnings: list[str] = Field(default_factory=list)
    features: HouseFeatures
    created_at: datetime
    model_version: str = "1.0.0"
    schema_version: str = "1.0.0"


class BatchEstimationResult(BaseModel):
    model_config = ConfigDict(extra="forbid")
    count: int
    results: list[EstimationResult]


class HistoryRecord(BaseModel):
    model_config = ConfigDict(extra="forbid")
    record_id: str
    features: HouseFeatures
    predicted_price: float
    warnings: list[str] = Field(default_factory=list)
    created_at: datetime


class HistoryListResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    count: int
    records: list[HistoryRecord]


class CompareRequest(BaseModel):
    model_config = ConfigDict(extra="forbid")
    record_ids: list[str] = Field(min_length=1, max_length=10)
    live_features: list[HouseFeatures] | None = Field(default=None, max_length=10)


class CompareRow(BaseModel):
    model_config = ConfigDict(extra="forbid")
    label: str
    source: Literal["history", "live"]
    record_id: str | None = None
    predicted_price: float
    warnings: list[str] = Field(default_factory=list)
    features: HouseFeatures


class CompareResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    count: int
    feature_order: list[str]
    rows: list[CompareRow]


class BffHealthResponse(BaseModel):
    model_config = ConfigDict(extra="forbid")
    status: Literal["ok", "degraded", "unavailable"]
    ml_model_status: Literal["ok", "unreachable", "unknown"]
    ml_model_url: str
    ml_model_version: str | None = None
    ml_schema_version: str | None = None


class ErrorDetail(BaseModel):
    field: str
    message: str


class ErrorPayload(BaseModel):
    code: Literal[
        "VALIDATION_ERROR",
        "MODEL_UNAVAILABLE",
        "MODEL_TIMEOUT",
        "NOT_FOUND",
        "INTERNAL_ERROR",
    ]
    message: str
    details: list[ErrorDetail] | None = None
    request_id: str


class ErrorResponse(BaseModel):
    error: ErrorPayload
