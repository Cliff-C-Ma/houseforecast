"""ml-model 的 HTTP 客户端 —— 超时、重试、错误分类。"""
from __future__ import annotations

import uuid
from typing import Any

import httpx

from .. import config


def classify_model_error(status=None, error_type=None):
    if error_type == "timeout":
        return {"code": "MODEL_TIMEOUT", "message": "ml-model 调用超时"}
    if error_type == "connection" or status is None or status >= 500:
        return {"code": "MODEL_UNAVAILABLE", "message": "ml-model 不可用"}
    return {"code": "MODEL_UNAVAILABLE", "message": f"ml-model 返回 {status}"}


class MLClient:
    def __init__(self, predict_url=None, health_url=None, info_url=None, timeout=None):
        self.predict_url = predict_url or config.ML_MODEL_PREDICT_URL
        self.health_url = health_url or config.ML_MODEL_HEALTH_URL
        self.info_url = info_url or config.ML_MODEL_INFO_URL
        self.timeout = timeout or config.HTTP_TIMEOUT_SECONDS

    def predict(self, features_list):
        """features_list 可以是单条 dict 或 list[dict]；返回 ml-model 响应 body。"""
        request_id = str(uuid.uuid4())
        payload = features_list[0] if len(features_list) == 1 and isinstance(features_list[0], dict) and not hasattr(features_list[0], "keys") else features_list
        if isinstance(payload, list) and len(payload) == 1:
            payload = payload[0]
        with httpx.Client(timeout=self.timeout) as client:
            resp = client.post(
                self.predict_url,
                json=payload,
                headers={"X-Request-ID": request_id},
            )
        return resp.status_code, resp.json()

    def predict_batch(self, features_list):
        request_id = str(uuid.uuid4())
        with httpx.Client(timeout=self.timeout) as client:
            resp = client.post(
                self.predict_url,
                json=features_list,
                headers={"X-Request-ID": request_id},
            )
        return resp.status_code, resp.json()

    def health(self):
        try:
            with httpx.Client(timeout=self.timeout) as client:
                resp = client.get(self.health_url)
            if resp.status_code == 200:
                body = resp.json()
                return "ok", body.get("model_version"), body.get("schema_version")
            return "unreachable", None, None
        except Exception:
            return "unreachable", None, None

    def model_info(self):
        try:
            with httpx.Client(timeout=self.timeout) as client:
                resp = client.get(self.info_url)
            return resp.status_code, resp.json()
        except Exception as exc:
            return None, {"error": {"code": "MODEL_UNAVAILABLE", "message": str(exc)}}