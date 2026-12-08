"""GET /api/history & DELETE /api/history/{record_id} —— 历史记录。"""
from __future__ import annotations

import uuid

from fastapi import APIRouter, HTTPException, Request

from ..schemas import HistoryListResponse

router = APIRouter(prefix="/api", tags=["history"])


@router.get("/history", response_model=HistoryListResponse)
def list_history(request: Request, limit: int = 50):
    db = request.app.state.db
    records = db.list(limit=limit)
    return HistoryListResponse(count=len(records), records=records)


@router.delete("/history/{record_id}", status_code=204)
def delete_history(request: Request, record_id: str):
    db = request.app.state.db
    deleted = db.delete(record_id)
    if deleted == 0:
        raise HTTPException(
            status_code=404,
            detail={"error": {"code": "NOT_FOUND", "message": "record not found", "request_id": str(uuid.uuid4())}},
        )
    return None
