"""GET /health —— BFF 自身 + 下游 ml-model。"""
from __future__ import annotations

from fastapi import APIRouter, Request

from ..schemas import BffHealthResponse

router = APIRouter(tags=["ops"])


@router.get("/health", response_model=BffHealthResponse)
def health(request: Request):
    ml = request.app.state.ml
    ml_status, mv, sv = ml.health()
    base_url = ml.predict_url.replace("/predict", "")
    return BffHealthResponse(
        status="ok" if ml_status == "ok" else "degraded",
        ml_model_status=ml_status,
        ml_model_url=base_url,
        ml_model_version=mv,
        ml_schema_version=sv,
    )
