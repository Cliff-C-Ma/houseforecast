"""POST /api/batch-submit —— 批量估算。"""
from __future__ import annotations

import uuid
from datetime import datetime, timezone

from fastapi import APIRouter, HTTPException, Request

from ..schemas import BatchEstimationResult, BatchSubmitItem, EstimationResult

router = APIRouter(prefix="/api", tags=["estimator"])


@router.post("/batch-submit", response_model=BatchEstimationResult, status_code=200)
def batch_submit(request: Request, items: list[BatchSubmitItem]):
    db = request.app.state.db
    ml = request.app.state.ml
    rid = str(uuid.uuid4())
    try:
        status, body = ml.predict_batch([it.model_dump() for it in items])
    except Exception as exc:
        raise HTTPException(
            status_code=502,
            detail={"error": {"code": "MODEL_UNAVAILABLE", "message": str(exc), "request_id": rid}},
        )
    if status != 200:
        raise HTTPException(
            status_code=502,
            detail={"error": {"code": "MODEL_UNAVAILABLE", "message": f"ml-model {status}", "request_id": rid}},
        )

    predictions = body["predictions"]
    results = []
    for i, item in enumerate(items):
        pred = predictions[i]
        record_id = db.write(
            features=item.model_dump(),
            predicted_price=pred["predicted_price"],
            warnings=pred.get("warnings", []),
        )
        results.append(EstimationResult(
            record_id=record_id,
            predicted_price=pred["predicted_price"],
            warnings=pred.get("warnings", []),
            features=item,
            created_at=datetime.now(timezone.utc),
            model_version=body.get("model_version", "unknown"),
            schema_version=body.get("schema_version", "unknown"),
        ))
    return BatchEstimationResult(count=len(results), results=results)
