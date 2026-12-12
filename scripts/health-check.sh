#!/usr/bin/env bash
set -uo pipefail

GREEN="\033[32m"
RED="\033[31m"
YELLOW="\033[33m"
NC="\033[0m"

pass=0
fail=0

check() {
  local name=$1 url=$2 expect=${3:-200}
  local resp body
  resp=$(curl -s -o /dev/null -w "%{http_code}" --max-time 5 "$url" 2>/dev/null)
  body=$(curl -s --max-time 5 "$url" 2>/dev/null || echo "")

  if [ "$resp" = "$expect" ]; then
    echo -e "  ${GREEN}✅${NC} $name"
    pass=$((pass + 1))
  elif [ -z "$resp" ]; then
    echo -e "  ${RED}❌${NC} $name — 连接超时 ($url)"
    fail=$((fail + 1))
  else
    echo -e "  ${RED}❌${NC} $name — HTTP $resp (期望 $expect)"
    fail=$((fail + 1))
  fi
}

echo "╔══════════════════════════════════════════════════════════════╗"
echo "║  PriceForcast · 全链路健康检查                                   ║"
echo "╚══════════════════════════════════════════════════════════════╝"
echo ""

echo "── 下游服务 ──"
check "ml-model     (8000)"   "http://localhost:8000/health"    "200"
check "python-bff   (8001)"   "http://localhost:8001/health"    "200"
check "java-market  (8080)"   "http://localhost:8080/health"    "200"

echo ""
echo "── Portal (3000) 代理测试 ──"
check "portal /"              "http://localhost:3000/"           "200"
check "portal → bff /health"  "http://localhost:3000/api/bff/health" "200"
check "portal → market /health" "http://localhost:3000/api/market/health" "200"

echo ""
echo "── Swagger 文档 ──"
check "ml-model docs"         "http://localhost:8000/docs"      "200"
check "python-bff docs"       "http://localhost:8001/docs"      "200"

echo ""
echo "── 核心业务接口 ──"
check "GET /model-info (ml-model)"        "http://localhost:8000/model-info"        "200"
check "GET /api/model-info (python-bff)"   "http://localhost:8001/api/model-info"    "200"
check "GET /model-info (portal → bff)"    "http://localhost:3000/api/bff/api/model-info" "200"
check "GET /summary (java-market)"        "http://localhost:8080/api/market/summary" "200"

PRED_BODY='{"square_footage":2000,"bedrooms":3,"bathrooms":2,"year_built":2000,"lot_size":7500,"distance_to_city_center":4,"school_rating":8}'
PRED_RESP=$(curl -s -o /dev/null -w "%{http_code}" -X POST http://localhost:8000/predict \
  -H "Content-Type: application/json" -d "$PRED_BODY" 2>/dev/null)
if [ "$PRED_RESP" = "200" ]; then
  echo -e "  ${GREEN}✅${NC} POST /predict (ml-model, 真实预测)"
  pass=$((pass + 1))
else
  echo -e "  ${RED}❌${NC} POST /predict (ml-model) — HTTP $PRED_RESP"
  fail=$((fail + 1))
fi

echo ""
echo "╔══════════════════════════════════════════════════════════════╗"
echo -e "║  结果: ${GREEN}$pass 通过${NC} / ${RED}$fail 失败${NC}"
echo "╚══════════════════════════════════════════════════════════════╝"

[ $fail -gt 0 ] && exit 1 || exit 0