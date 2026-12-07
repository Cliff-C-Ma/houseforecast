#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
SERVICE="$ROOT/services/ml-model"
cd "$SERVICE"

if [ ! -x .venv/bin/python ]; then
  echo "[train] 创建独立 venv"
  python3 -m venv .venv
  .venv/bin/pip install -r requirements.txt
fi

echo "[train] 读取 docs/HousePriceDataset.csv 并生成 artifacts/"
.venv/bin/python -m app.train
echo "[train] 产物：artifacts/model.joblib、metrics.json、feature_schema.json"
