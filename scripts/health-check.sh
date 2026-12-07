#!/usr/bin/env bash
set -euo pipefail

# 阶段 1 只检查已实现的 ml-model；阶段 3 会补 :8001 / :8080 / :3000
URL="${ML_MODEL_URL:-http://localhost:8000}"
echo "[health] 检查 $URL/health"
curl -fsS "$URL/health"
echo
echo "[health] Swagger: $URL/docs"
