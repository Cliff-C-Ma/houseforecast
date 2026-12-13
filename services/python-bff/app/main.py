"""python-bff FastAPI 应用入口。"""
from __future__ import annotations

import uuid
from contextlib import asynccontextmanager

from fastapi import FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse
from starlette.exceptions import HTTPException as StarletteHTTPException

from . import config
from .contract import assert_contract_homology
from .db.sqlite_store import SQLiteHistoryStore
from .clients.ml_client import MLClient


@asynccontextmanager
async def lifespan(app: FastAPI):
    assert_contract_homology()
    app.state.db = SQLiteHistoryStore(config.DB_PATH)
    app.state.ml = MLClient()
    yield


app = FastAPI(
    title="priceforcast python-bff API",
    version=config.APP_VERSION,
    lifespan=lifespan,
)


@app.exception_handler(RequestValidationError)
async def validation_handler(request: Request, exc: RequestValidationError):
    details = []
    for err in exc.errors():
        loc = err.get("loc", ())
        field = str(loc[-1]) if loc else "unknown"
        details.append({"field": field, "message": err.get("msg", "validation failed")})
    return JSONResponse(
        status_code=422,
        content={
            "error": {
                "code": "VALIDATION_ERROR",
                "message": "入参校验失败",
                "details": details,
                "request_id": str(uuid.uuid4()),
            }
        },
    )


@app.exception_handler(StarletteHTTPException)
async def http_exception_handler(request: Request, exc: StarletteHTTPException):
    body = exc.detail if isinstance(exc.detail, dict) else {
        "error": {
            "code": "INTERNAL_ERROR",
            "message": str(exc.detail),
            "request_id": str(uuid.uuid4()),
        }
    }
    return JSONResponse(status_code=exc.status_code, content=body)


@app.exception_handler(Exception)
async def unhandled_handler(request: Request, exc: Exception):
    return JSONResponse(
        status_code=500,
        content={
            "error": {
                "code": "INTERNAL_ERROR",
                "message": f"unhandled error: {exc}",
                "request_id": str(uuid.uuid4()),
            }
        },
    )


from .routers.submit import router as submit_router
from .routers.batch import router as batch_router
from .routers.history import router as history_router
from .routers.compare import router as compare_router
from .routers.health import router as health_router
from .routers.model_info import router as model_info_router
from .routers.diagnostics import router as diagnostics_router

app.include_router(submit_router)
app.include_router(batch_router)
app.include_router(history_router)
app.include_router(compare_router)
app.include_router(health_router)
app.include_router(model_info_router)
app.include_router(diagnostics_router)