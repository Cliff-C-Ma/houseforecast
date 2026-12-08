"""POST /api/submit —— 单条估算。"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Request

from ..schemas import EstimationResult, SubmitRequest

router = APIRouter(prefix="/api", tags=["estimator"])


@router.post("/submit", response_model=EstimationResult, status_code=200)
def submit(request: Request, body: SubmitRequest):
    rid = str(uuid.uuid4())
    db = request.app.state.db
    ml = request.app.state.ml
    try:
        status, resp_body = ml.predict([body.model_dump()])
    except Exception as exc:
        code, msg = ("MODEL_TIMEOUT", "ml-model 调用超时") if "Timeout" in type(exc).__name__ else ("MODEL_UNAVAILABLE", str(exc))
        raise HTTPException(
            status_code=504 if code == "MODEL_TIMEOUT" else 502,
            detail=_error(code, msg, rid),
        )

    if status != 200:
        raise HTTPException(
            status_code=502,
            detail=_error("MODEL_UNAVAILABLE", f"ml-model 返回 {status}", rid),
        )

    prediction = resp_body["predictions"][0]
    record_id = db.write(
        features=body.model_dump(),
        predicted_price=prediction["predicted_price"],
        warnings=prediction.get("warnings", []),
    )
    return EstimationResult(
        record_id=record_id,
        predicted_price=prediction["predicted_price"],
        warnings=prediction.get("warnings", []),
        features=body,
        created_at=datetime.now(timezone.utc),
        model_version=resp_body.get("model_version", "unknown"),
        schema_version=resp_body.get("schema_version", "unknown"),
    )


def _error(code, message, rid):
    return {"error": {"code": code, "message": message, "request_id": rid}}
