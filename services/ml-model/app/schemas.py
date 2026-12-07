"""Pydantic 请求 / 响应模型：字段顺序与硬边界全部取自 contracts，而非手写第二份。"""
from __future__ import annotations

from pydantic import BaseModel, ConfigDict, Field, field_validator

from app.contract import contract

_S = contract.specs

EXAMPLE_SINGLE = {
    "square_footage": 1550,
    "bedrooms": 3,
    "bathrooms": 2,
    "year_built": 1997,
    "lot_size": 6800,
    "distance_to_city_center": 4.1,
    "school_rating": 7.6,
}


def _description(name: str) -> str:
    return f"{_S[name].description}；单位假设：{_S[name].unit}"


class HouseFeatures(BaseModel):
    model_config = ConfigDict(
        extra="forbid",
        allow_inf_nan=False,
        json_schema_extra={"example": EXAMPLE_SINGLE},
    )

    square_footage: int = Field(
        ge=_S["square_footage"].minimum,
        le=_S["square_footage"].maximum,
        description=_description("square_footage"),
    )
    bedrooms: int = Field(
        ge=_S["bedrooms"].minimum,
        le=_S["bedrooms"].maximum,
        description=_description("bedrooms"),
    )
    bathrooms: float = Field(
        ge=_S["bathrooms"].minimum,
        le=_S["bathrooms"].maximum,
        description=_description("bathrooms") + "；只允许 0.5 的整数倍",
    )
    year_built: int = Field(
        ge=_S["year_built"].minimum,
        le=_S["year_built"].maximum,
        description=_description("year_built"),
    )
    lot_size: int = Field(
        ge=_S["lot_size"].minimum,
        le=_S["lot_size"].maximum,
        description=_description("lot_size"),
    )
    distance_to_city_center: float = Field(
        ge=_S["distance_to_city_center"].minimum,
        le=_S["distance_to_city_center"].maximum,
        description=_description("distance_to_city_center"),
    )
    school_rating: float = Field(
        ge=_S["school_rating"].minimum,
        le=_S["school_rating"].maximum,
        description=_description("school_rating"),
    )

    @field_validator("bathrooms")
    @classmethod
    def half_step_only(cls, value: float) -> float:
        step = _S["bathrooms"].multiple_of
        if step is not None and abs(value / step - round(value / step)) > 1e-9:
            raise ValueError(f"bathrooms 必须是 {step} 的整数倍（半档）")
        return value


class PredictionItem(BaseModel):
    index: int
    predicted_price: float
    warnings: list[str]


class PredictResponse(BaseModel):
    count: int
    predictions: list[PredictionItem]
    model_version: str
    schema_version: str
    request_id: str
