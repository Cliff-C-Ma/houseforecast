"""POST /api/compare —— 并排对比。"""
from __future__ import annotations

import uuid

from fastapi import APIRouter, HTTPException, Request

from ..schemas import CompareRequest, CompareResponse, CompareRow, FEATURE_ORDER

router = APIRouter(prefix="/api", tags=["estimator"])


@router.post("/compare", response_model=CompareResponse, status_code=200)
def compare(request: Request, body: CompareRequest):
    db = request.app.state.db
    ml = request.app.state.ml
    rows = []

    for rid in body.record_ids:
        rec = db.get(rid)
        if rec is None:
            raise HTTPException(
                status_code=404,
                detail={"error": {"code": "NOT_FOUND", "message": f"record {rid} not found", "request_id": str(uuid.uuid4())}},
            )
        rows.append(CompareRow(
            label=rid[:8],
            source="history",
            record_id=rid,
            predicted_price=rec.predicted_price,
            warnings=rec.warnings,
            features=rec.features,
        ))

    if body.live_features:
        try:
            status, resp = ml.predict_batch([f.model_dump() for f in body.live_features])
        except Exception as exc:
            raise HTTPException(
                status_code=502,
                detail={"error": {"code": "MODEL_UNAVAILABLE", "message": str(exc), "request_id": str(uuid.uuid4())}},
            )
        if status != 200:
            raise HTTPException(
                status_code=502,
                detail={"error": {"code": "MODEL_UNAVAILABLE", "message": f"ml-model {status}", "request_id": str(uuid.uuid4())}},
            )
        predictions = resp["predictions"]
        for i, feat in enumerate(body.live_features):
            pred = predictions[i]
            rows.append(CompareRow(
                label=f"live-{i}",
                source="live",
                record_id=None,
                predicted_price=pred["predicted_price"],
                warnings=pred.get("warnings", []),
                features=feat,
            ))

    return CompareResponse(
        count=len(rows),
        feature_order=list(FEATURE_ORDER),
        rows=rows,
    )
