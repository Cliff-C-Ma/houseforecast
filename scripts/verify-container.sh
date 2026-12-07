#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
IMAGE="priceforcast/ml-model:verify"
NAME="priceforcast-ml-verify"

cleanup() {
  docker rm -f "$NAME" >/dev/null 2>&1 || true
}
trap cleanup EXIT

echo "[verify] 构建镜像（build context = 仓库根）"
docker build -f "$ROOT/services/ml-model/Dockerfile" -t "$IMAGE" "$ROOT"

echo "[verify] 启动容器并等待 /health"
docker run --rm -d --name "$NAME" -p 18000:8000 "$IMAGE" >/dev/null
for i in $(seq 1 60); do
  if curl -fsS http://localhost:18000/health >/dev/null 2>&1; then
    break
  fi
  if [ "$i" -eq 60 ]; then
    echo "[verify] 容器 /health 未就绪" >&2
    docker logs "$NAME" >&2 || true
    exit 1
  fi
  sleep 1
done

echo "[verify] /health"
curl -fsS http://localhost:18000/health
echo
echo "[verify] /predict 单条（冷启动后不依赖任何外部挂载）"
curl -fsS -X POST http://localhost:18000/predict \
  -H 'Content-Type: application/json' \
  -d '{"square_footage":1550,"bedrooms":3,"bathrooms":2,"year_built":1997,"lot_size":6800,"distance_to_city_center":4.1,"school_rating":7.6}'
echo
echo "[verify] /model-info 训练样本数"
curl -fsS http://localhost:18000/model-info | python3 -c "import json,sys; d=json.load(sys.stdin); print('training_samples =', d['training_samples'], '| features =', len(d['coefficients']))"
echo "[verify] 完成"
