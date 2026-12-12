#!/usr/bin/env bash
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"

GREEN="\033[32m"
RED="\033[31m"
YELLOW="\033[33m"
CYAN="\033[36m"
NC="\033[0m"

TOTAL_PASS=0
TOTAL_FAIL=0
FAIL_LAYERS=()

run_layer() {
  local title=$1 dir=$2 cmd=$3
  echo ""
  echo "──────────────────────────────────────────────────────────────"
  echo -e "  ${CYAN}▶${NC} $title"
  echo "──────────────────────────────────────────────────────────────"
  echo ""

  cd "$dir"
  if eval "$cmd"; then
    echo ""
    echo -e "  ${GREEN}✅ $title 通过${NC}"
    TOTAL_PASS=$((TOTAL_PASS + 1))
    return 0
  else
    echo ""
    echo -e "  ${RED}❌ $title 失败${NC}"
    TOTAL_FAIL=$((TOTAL_FAIL + 1))
    FAIL_LAYERS+=("$title")
    return 1
  fi
}

echo "╔══════════════════════════════════════════════════════════════╗"
echo "║  PriceForcast · 全栈测试套件                                     ║"
echo "╚══════════════════════════════════════════════════════════════╝"

echo ""
echo -e "${YELLOW}━━━ 第 0 步：健康检查（依赖 health-check.sh）━━━${NC}"
echo ""

if ! bash "$ROOT/scripts/health-check.sh"; then
  echo ""
  echo -e "${RED}❌ 存在不健康的服务，中止测试。先运行: bash scripts/start-all.sh${NC}"
  exit 1
fi

echo ""
echo -e "${GREEN}✅ 所有服务健康，继续执行测试${NC}"

# ── Layer 1: ml-model (pytest) ────────────────────────────────
run_layer "Layer 1 · ml-model (pytest)" \
  "$ROOT/services/ml-model" \
  ".venv/bin/python -m pytest tests/ -v" || true

# ── Layer 2: python-bff (pytest) ──────────────────────────────
run_layer "Layer 2 · python-bff (pytest)" \
  "$ROOT/services/python-bff" \
  ".venv/bin/python -m pytest tests/ -v" || true

# ── Layer 3: portal (playwright e2e) ──────────────────────────
run_layer "Layer 3 · portal (playwright e2e)" \
  "$ROOT/services/portal" \
  "npx playwright test" || true

# ── Summary ───────────────────────────────────────────────────
echo ""
echo "╔══════════════════════════════════════════════════════════════╗"
printf "║  汇总: ${GREEN}%d 通过${NC} / ${RED}%d 失败${NC}                                    \n" \
  "$TOTAL_PASS" "$TOTAL_FAIL"
echo "╚══════════════════════════════════════════════════════════════╝"

if [ ${#FAIL_LAYERS[@]} -gt 0 ]; then
  echo ""
  echo -e "${RED}失败的层:${NC}"
  for f in "${FAIL_LAYERS[@]}"; do
    echo -e "  ${RED}✗${NC} $f"
  done
  echo ""
  exit 1
fi

echo ""
echo -e "${GREEN}🎉 三层测试全部通过！${NC}"
exit 0