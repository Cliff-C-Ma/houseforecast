"""GET /api/model-info —— 透传下游 ml-model 的模型系数与性能指标。"""
from __future__ import annotations

from fastapi import APIRouter, Request
from fastapi.responses import JSONResponse

router = APIRouter(prefix="/api", tags=["model"])


@router.get("/model-info")
def model_info(request: Request):
    ml = request.app.state.ml
    status, body = ml.model_info()
    if status is None:
        return JSONResponse(status_code=502, content=body)
    if status >= 400:
        return JSONResponse(status_code=status, content=body)
    return body