"""GET /api/diagnostics —— 聚合所有服务健康状态，供 UI 健康检查页使用。"""
from __future__ import annotations

import time
from typing import Any

import httpx
from fastapi import APIRouter

from .. import config

router = APIRouter(tags=["ops"])


def _probe(name: str, url: str) -> dict[str, Any]:
    start = time.perf_counter()
    try:
        resp = httpx.get(url, timeout=config.HTTP_TIMEOUT_SECONDS)
        elapsed_ms = round((time.perf_counter() - start) * 1000, 1)
        body: Any
        try:
            body = resp.json()
        except Exception:
            body = {"raw": resp.text[:200]}
        return {
            "name": name,
            "url": url,
            "status": "ok" if resp.status_code == 200 else "unavailable",
            "http_status": resp.status_code,
            "latency_ms": elapsed_ms,
            "detail": body,
        }
    except httpx.ConnectError:
        return {
            "name": name,
            "url": url,
            "status": "unreachable",
            "http_status": None,
            "latency_ms": round((time.perf_counter() - start) * 1000, 1),
            "detail": {"error": "Connection refused"},
        }
    except httpx.TimeoutException:
        return {
            "name": name,
            "url": url,
            "status": "timeout",
            "http_status": None,
            "latency_ms": round((time.perf_counter() - start) * 1000, 1),
            "detail": {"error": "Request timed out"},
        }
    except Exception as exc:
        return {
            "name": name,
            "url": url,
            "status": "error",
            "http_status": None,
            "latency_ms": round((time.perf_counter() - start) * 1000, 1),
            "detail": {"error": str(exc)},
        }


@router.get("/api/diagnostics")
def diagnostics() -> dict[str, Any]:
    start = time.perf_counter()

    ml = _probe("ml-model", config.ML_MODEL_HEALTH_URL)
    market = _probe("java-market", config.JAVA_MARKET_HEALTH_URL)

    overall = "ok"
    if ml["status"] != "ok" or market["status"] != "ok":
        overall = "degraded"
    if ml["status"] != "ok" and market["status"] != "ok":
        overall = "unavailable"

    return {
        "status": overall,
        "timestamp": time.strftime("%Y-%m-%dT%H:%M:%SZ", time.gmtime()),
        "services": [ml, market],
        "checked_in_ms": round((time.perf_counter() - start) * 1000, 1),
    }