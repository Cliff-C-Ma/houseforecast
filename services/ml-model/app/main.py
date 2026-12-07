"""任务 1 · 房价预测模型 API（FastAPI）。三个端点：predict / model-info / health。"""
from __future__ import annotations

import time
import uuid

from fastapi import Body, FastAPI, Request
from fastapi.exceptions import RequestValidationError
from fastapi.responses import JSONResponse

from app import config, contract
from app.model import ModelNotReady, ModelRegistry
from app.schemas import EXAMPLE_SINGLE, HouseFeatures, PredictionItem, PredictResponse

app = FastAPI(
    title="priceforcast ml-model API",
    version="1.0.0",
    description=(
        "基于随附数据集的房价回归模型。7 个特征的权威定义见 contracts/schemas/features.schema.json；"
        "面积/地块单位假设为平方英尺、距离假设为公里、评分为 0-10，price 币种未标注。"
        "超出训练范围的值放行并在 warnings 中标明外推。"
    ),
)

# 契约漂移或服务带状态都在这里尽早失败（project_design.md 9.3 约定 1 / 5 / 6）
contract.assert_matches_pydantic()
registry = ModelRegistry()
registry.load()


def _error(request: Request, status: int, code: str, message: str, details: list[dict]) -> JSONResponse:
    return JSONResponse(
        status_code=status,
        content={
            "error": {
                "code": code,
                "message": message,
                "details": details,
                "request_id": getattr(request.state, "request_id", "-"),
            }
        },
    )


@app.middleware("http")
async def request_context(request: Request, call_next):
    """请求 ID 贯穿全链路 + 计时埋点占位（约定 7），暂不接监控/追踪系统。"""
    request_id = request.headers.get("X-Request-Id") or str(uuid.uuid4())
    request.state.request_id = request_id
    started = time.perf_counter()
    response = await call_next(request)
    response.headers["X-Request-Id"] = request_id
    response.headers["X-Process-Time-Ms"] = f"{(time.perf_counter() - started) * 1000:.2f}"
    return response


@app.exception_handler(RequestValidationError)
async def validation_error_handler(request: Request, exc: RequestValidationError):
    details = []
    for error in exc.errors():
        parts = [str(part) for part in error.get("loc", ()) if part not in ("body", "query", "path")]
        details.append({"field": ".".join(parts) or "body", "message": error.get("msg", "invalid")})
    return _error(request, 422, "VALIDATION_ERROR", "请求参数校验失败", details)


@app.exception_handler(ModelNotReady)
async def model_not_ready_handler(request: Request, exc: ModelNotReady):
    return _error(request, 503, "MODEL_NOT_READY", str(exc), [])


@app.exception_handler(Exception)
async def unexpected_error_handler(request: Request, exc: Exception):
    return _error(request, 500, "INTERNAL_ERROR", f"服务内部错误：{type(exc).__name__}", [])


BODY_EXAMPLES = {
    "single": {
        "summary": "单条（取自 TestDataForPrediction.csv 第 1 行）",
        "value": EXAMPLE_SINGLE,
    },
    "batch": {
        "summary": "批量示例（含第 6 行外推样本）",
        "value": [
            EXAMPLE_SINGLE,
            {
                "square_footage": 2300,
                "bedrooms": 4,
                "bathrooms": 3,
                "year_built": 2013,
                "lot_size": 10300,
                "distance_to_city_center": 8.0,
                "school_rating": 9.2,
            },
        ],
    },
}


@app.post(
    "/predict",
    response_model=PredictResponse,
    tags=["prediction"],
    summary="单条或批量房价预测",
)
def predict(
    request: Request,
    body: HouseFeatures | list[HouseFeatures] = Body(..., openapi_examples=BODY_EXAMPLES),
):
    rows = [body] if isinstance(body, HouseFeatures) else list(body)
    if not rows:
        return _error(request, 422, "VALIDATION_ERROR", "批量请求至少需要 1 条", [{"field": "body", "message": "empty array"}])
    if len(rows) > config.settings.max_batch_size:
        return _error(
            request,
            413,
            "BATCH_TOO_LARGE",
            f"批量条数 {len(rows)} 超过上限 {config.settings.max_batch_size}",
            [{"field": "body", "message": "batch too large"}],
        )
    if not registry.ready:
        raise ModelNotReady(registry.load_error or "模型未加载")

    payload = [row.model_dump() for row in rows]
    values = registry.predict(payload)
    predictions = [
        PredictionItem(
            index=index,
            predicted_price=value,
            warnings=registry.warnings_for(payload[index]),
        )
        for index, value in enumerate(values)
    ]
    return PredictResponse(
        count=len(predictions),
        predictions=predictions,
        model_version=registry.payload["model_version"],
        schema_version=registry.payload["schema_version"],
        request_id=request.state.request_id,
    )


@app.get("/model-info", tags=["model"], summary="模型系数与性能指标")
def model_info(request: Request):
    return registry.info()


@app.get("/health", tags=["ops"], summary="健康检查")
def health(request: Request):
    body = registry.health()
    status = 200 if registry.ready else 503
    return JSONResponse(status_code=status, content=body)
