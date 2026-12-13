#!/usr/bin/env bash
set -euo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
cd "$ROOT"

ML_MODEL_MODE="process"

usage() {
  cat <<EOF
用法: bash scripts/start-all.sh [选项]

选项:
  --ml-model=process   ml-model 用本地进程启动 (默认)
  --ml-model=docker     ml-model 用 Docker 容器启动
  -h, --help            显示帮助
EOF
}

for arg in "$@"; do
  case "$arg" in
    --ml-model=process) ML_MODEL_MODE="process" ;;
    --ml-model=docker)  ML_MODEL_MODE="docker" ;;
    -h|--help)          usage; exit 0 ;;
    *) echo "未知参数: $arg"; usage; exit 1 ;;
  esac
done

ML_IMAGE="priceforcast/ml-model:latest"
ML_CONTAINER="priceforcast-ml-model"

if [ "$ML_MODEL_MODE" = "docker" ] && ! docker info >/dev/null 2>&1; then
  echo "❌ Docker daemon 不可达（未启动 Docker Desktop / Colima）"
  echo "   请先启动 Docker，然后重新运行本脚本"
  echo "   或使用 --ml-model=process 改用进程模式"
  exit 1
fi

echo "╔══════════════════════════════════════════════════════════════╗"
echo "║  PriceForcast · 一键启动                                      ║"
echo "║  ml-model 模式: ${ML_MODEL_MODE}"
echo "╚══════════════════════════════════════════════════════════════╝"

cleanup_pid() {
  local port=$1
  local pids
  pids=$(lsof -ti:"$port" 2>/dev/null || true)
  if [ -n "$pids" ]; then
    echo "  ⚠️  端口 $port 已被占用 (PID: $pids)，先终止..."
    echo "$pids" | xargs kill -9 2>/dev/null || true
    sleep 1
  fi
}

cleanup_pid 8000
cleanup_pid 8001
cleanup_pid 8080
cleanup_pid 3000

if [ "$ML_MODEL_MODE" = "docker" ]; then
  docker rm -f "$ML_CONTAINER" >/dev/null 2>&1 || true
fi

mkdir -p "$ROOT/.pids"

# ── 1. ml-model (FastAPI, :8000) ──────────────────────────
echo ""
echo "[1/4] ▶  启动 ml-model (端口 8000) [${ML_MODEL_MODE}]"

if [ "$ML_MODEL_MODE" = "docker" ]; then
  if ! docker image inspect "$ML_IMAGE" >/dev/null 2>&1; then
    echo "  🐳 镜像不存在，开始构建..."
    docker build \
      -f "$ROOT/services/ml-model/Dockerfile" \
      -t "$ML_IMAGE" \
      "$ROOT"
    echo "  ✅ 镜像构建完成: $ML_IMAGE"
  else
    echo "  🐳 使用已有镜像: $ML_IMAGE"
  fi
  docker run -d \
    --name "$ML_CONTAINER" \
    -p 8000:8000 \
    --restart unless-stopped \
    "$ML_IMAGE" >/dev/null
  echo "  ✅ 容器已启动: $ML_CONTAINER"
else
  cd "$ROOT/services/ml-model"
  if [ ! -f "artifacts/model.joblib" ]; then
    echo "  ⚠️  模型产物不存在，先训练..."
    bash "$ROOT/scripts/train.sh"
  fi
  if [ ! -x ".venv/bin/python" ]; then
    echo "  ⚠️  venv 不存在，创建中..."
    python3 -m venv .venv
    .venv/bin/pip install -r requirements.txt -q
  fi
  nohup .venv/bin/python -m uvicorn app.main:app \
    --host 0.0.0.0 --port 8000 \
    > "$ROOT/.pids/ml-model.log" 2>&1 &
  echo $! > "$ROOT/.pids/ml-model.pid"
  echo "  PID=$(cat "$ROOT/.pids/ml-model.pid")"
fi

# ── 2. python-bff (FastAPI, :8001) ────────────────────────
echo ""
echo "[2/4] ▶  启动 python-bff (端口 8001)"
cd "$ROOT/services/python-bff"
if [ ! -x ".venv/bin/python" ]; then
  echo "  ⚠️  venv 不存在，创建中..."
  python3 -m venv .venv
  .venv/bin/pip install -r requirements.txt -q
fi
nohup .venv/bin/python -m uvicorn app.main:app \
  --host 0.0.0.0 --port 8001 \
  > "$ROOT/.pids/python-bff.log" 2>&1 &
echo $! > "$ROOT/.pids/python-bff.pid"
echo "  PID=$(cat "$ROOT/.pids/python-bff.pid")"

# ── 3. java-market (Spring Boot, :8080) ───────────────────
echo ""
echo "[3/4] ▶  启动 java-market (端口 8080)"
cd "$ROOT/services/java-market"
export APP_ML_MODEL_URL="${APP_ML_MODEL_URL:-http://localhost:8000}"
nohup mvn -q spring-boot:run \
  -Dspring-boot.run.arguments="--server.port=8080" \
  > "$ROOT/.pids/java-market.log" 2>&1 &
echo $! > "$ROOT/.pids/java-market.pid"
echo "  PID=$(cat "$ROOT/.pids/java-market.pid")"

# ── 4. portal (Next.js, :3000) ───────────────────────────
echo ""
echo "[4/4] ▶  启动 Next.js portal (端口 3000)"
cd "$ROOT/services/portal"
export BFF_URL="${BFF_URL:-http://localhost:8001}"
export NEXT_PUBLIC_BFF_URL="${NEXT_PUBLIC_BFF_URL:-http://localhost:8001}"
export NEXT_PUBLIC_MARKET_URL="${NEXT_PUBLIC_MARKET_URL:-http://localhost:8080}"
if [ ! -d "node_modules" ]; then
  echo "  ⚠️  node_modules 不存在，pnpm install..."
  pnpm install --no-frozen-lockfile -q
fi
nohup pnpm dev > "$ROOT/.pids/portal.log" 2>&1 &
echo $! > "$ROOT/.pids/portal.pid"
echo "  PID=$(cat "$ROOT/.pids/portal.pid")"

# ── 等待 + 健康检查 ────────────────────────────────────────
echo ""
echo "╔══════════════════════════════════════════════════════════════╗"
echo "║  等待服务就绪 (最多 60s)...                                      ║"
echo "╚══════════════════════════════════════════════════════════════╝"
sleep 3

check_http() {
  local name=$1 url=$2 max_wait=${3:-30}
  local i=0
  while [ $i -lt $max_wait ]; do
    if curl -fsS "$url" > /dev/null 2>&1; then
      echo "  ✅ $name ($url)"
      return 0
    fi
    i=$((i + 1))
    sleep 2
  done
  echo "  ❌ $name 未在 ${max_wait}s 内就绪 ($url)"
  return 1
}

FAIL=0
check_http "ml-model"    "http://localhost:8000/health"    30 || FAIL=1
check_http "python-bff"  "http://localhost:8001/health"    30 || FAIL=1
check_http "java-market" "http://localhost:8080/health" 60 || FAIL=1
check_http "portal"      "http://localhost:3000/"          30 || FAIL=1

echo ""
if [ $FAIL -eq 0 ]; then
  echo "🎉 全部服务启动成功！"
  echo ""
  echo "  ml-model:    http://localhost:8000/docs  [$ML_MODEL_MODE]"
  echo "  Portal:      http://localhost:3000"
  echo "  python-bff:  http://localhost:8001/docs"
  echo "  java-market: http://localhost:8080/actuator/swagger-ui.html"
  echo ""
  echo "  一键停止: bash scripts/stop-all.sh"
  echo "  健康检查: http://localhost:3000/health"
else
  echo "⚠️  部分服务启动失败，请查看日志:"
  if [ "$ML_MODEL_MODE" = "docker" ]; then
    echo "  docker logs $ML_CONTAINER"
  else
    echo "  tail -f $ROOT/.pids/ml-model.log"
  fi
  echo "  tail -f $ROOT/.pids/*.log"
  exit 1
fi