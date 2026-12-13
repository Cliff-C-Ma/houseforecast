#!/usr/bin/env bash
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PIDDIR="$ROOT/.pids"
mkdir -p "$PIDDIR"

SERVICES=("ml-model" "python-bff" "java-market" "portal")
PORTS=(8000 8001 8080 3000)
URLS=("http://localhost:8000/docs" "http://localhost:8001/docs" "http://localhost:8080/swagger-ui.html" "http://localhost:3000")

current=0
mode="start"

RED='\033[0;31m'
GREEN='\033[0;32m'
YELLOW='\033[1;33m'
CYAN='\033[0;36m'
BOLD='\033[1m'
DIM='\033[2m'
RESET='\033[0m'

service_status() {
  local port=$1
  if lsof -ti:"$port" >/dev/null 2>&1; then
    return 0
  fi
  return 1
}

render_menu() {
  clear
  echo -e "${BOLD}╔══════════════════════════════════════════════════════════════╗${RESET}"
  echo -e "${BOLD}║  PriceForcast · 启动服务                                       ║${RESET}"
  echo -e "${BOLD}╚══════════════════════════════════════════════════════════════╝${RESET}"
  echo ""

  for i in "${!SERVICES[@]}"; do
    name="${SERVICES[$i]}"
    port="${PORTS[$i]}"
    url="${URLS[$i]}"

    if service_status "$port"; then
      icon="${GREEN}●${RESET}"
      label="${GREEN}运行中${RESET}"
    else
      icon="○"
      label="${DIM}已停止${RESET}"
    fi

    if [ "$i" -eq "$current" ]; then
      echo -e "${CYAN}▶${RESET} ${BOLD}${name}${RESET}  ${label}  ${DIM}(:${port})${RESET}"
      echo -e "   ${DIM}${url}${RESET}"
    else
      echo -e "  ${icon} ${name}  ${label}  ${DIM}(:${port})${RESET}"
    fi
  done

  echo ""
  echo -e "${DIM}─────────────────────────────────────────────────────────────${RESET}"
  echo -e "  ${CYAN}↑/↓${RESET} 选择    ${CYAN}Enter${RESET} 启动    ${CYAN}A${RESET} 全部启动    ${CYAN}Q${RESET} 退出"
  echo ""
}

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

start_service() {
  local idx=$1
  local name="${SERVICES[$idx]}"
  local port="${PORTS[$idx]}"

  render_menu

  case "$name" in
    ml-model)
      cleanup_pid 8000
      cd "$ROOT/services/ml-model"
      if [ ! -f "artifacts/model.joblib" ]; then
        echo -e "  ${YELLOW}⚠️  模型产物不存在，先训练...${RESET}"
        bash "$ROOT/scripts/train.sh" || { echo -e "  ${RED}❌ 训练失败${RESET}"; sleep 2; return 1; }
      fi
      if [ ! -x ".venv/bin/python" ]; then
        echo -e "  ${YELLOW}⚠️  venv 不存在，创建中...${RESET}"
        python3 -m venv .venv
        .venv/bin/pip install -r requirements.txt -q
      fi
      nohup .venv/bin/python -m uvicorn app.main:app \
        --host 0.0.0.0 --port 8000 \
        > "$PIDDIR/ml-model.log" 2>&1 &
      echo $! > "$PIDDIR/ml-model.pid"
      echo -e "  ${GREEN}✅ ml-model PID=$(cat "$PIDDIR/ml-model.pid")${RESET}"
      ;;

    python-bff)
      cleanup_pid 8001
      cd "$ROOT/services/python-bff"
      if [ ! -x ".venv/bin/python" ]; then
        echo -e "  ${YELLOW}⚠️  venv 不存在，创建中...${RESET}"
        python3 -m venv .venv
        .venv/bin/pip install -r requirements.txt -q
      fi
      nohup .venv/bin/python -m uvicorn app.main:app \
        --host 0.0.0.0 --port 8001 \
        > "$PIDDIR/python-bff.log" 2>&1 &
      echo $! > "$PIDDIR/python-bff.pid"
      echo -e "  ${GREEN}✅ python-bff PID=$(cat "$PIDDIR/python-bff.pid")${RESET}"
      ;;

    java-market)
      cleanup_pid 8080
      cd "$ROOT/services/java-market"
      export APP_ML_MODEL_URL="${APP_ML_MODEL_URL:-http://localhost:8000}"
      nohup mvn -q spring-boot:run \
        -Dspring-boot.run.arguments="--server.port=8080" \
        > "$PIDDIR/java-market.log" 2>&1 &
      echo $! > "$PIDDIR/java-market.pid"
      echo -e "  ${GREEN}✅ java-market PID=$(cat "$PIDDIR/java-market.pid")${RESET}"
      ;;

    portal)
      cleanup_pid 3000
      cd "$ROOT/services/portal"
      export BFF_URL="${BFF_URL:-http://localhost:8001}"
      export NEXT_PUBLIC_BFF_URL="${NEXT_PUBLIC_BFF_URL:-http://localhost:8001}"
      export NEXT_PUBLIC_MARKET_URL="${NEXT_PUBLIC_MARKET_URL:-http://localhost:8080}"
      if [ ! -d "node_modules" ]; then
        echo -e "  ${YELLOW}⚠️  node_modules 不存在，pnpm install...${RESET}"
        pnpm install --no-frozen-lockfile -q
      fi
      nohup pnpm dev > "$PIDDIR/portal.log" 2>&1 &
      echo $! > "$PIDDIR/portal.pid"
      echo -e "  ${GREEN}✅ portal PID=$(cat "$PIDDIR/portal.pid")${RESET}"
      ;;
  esac

  echo ""
  echo -e "${DIM}等待服务就绪...${RESET}"

  ready=false
  for _ in $(seq 1 15); do
    sleep 1
    if curl -fsS "http://localhost:${port}/health" >/dev/null 2>&1; then
      ready=true
      break
    fi
  done

  render_menu
  if $ready; then
    echo -e "  ${GREEN}✅ ${name} 已就绪${RESET}  ${DIM}(http://localhost:${port}/health)${RESET}"
  else
    echo -e "  ${YELLOW}⏳ ${name} 仍在启动中（15s 内未就绪）${RESET}  ${DIM}可查看 $PIDDIR/${name}.log${RESET}"
  fi

  echo ""
  read -n 1 -s -r -p "按任意键返回菜单..."
}

start_all() {
  for i in "${!SERVICES[@]}"; do
    start_service "$i" >/dev/null 2>&1
  done
}

export -f start_service cleanup_pid

tput civis

while true; do
  render_menu

  read -s -n 1 key
  case "$key" in
    $'\x1b')
      read -s -n 1 -t 0.1 key2
      read -s -n 1 -t 0.1 key3
      if [ "$key2" = "[" ]; then
        case "$key3" in
          A) current=$(( (current - 1 + ${#SERVICES[@]}) % ${#SERVICES[@]} )) ;;
          B) current=$(( (current + 1) % ${#SERVICES[@]} )) ;;
        esac
      fi
      ;;
    "")
      start_service "$current"
      ;;
    [Aa])
      for i in "${!SERVICES[@]}"; do
        start_service "$i"
      done
      read -n 1 -s -r -p "按任意键返回菜单..."
      ;;
    [Qq])
      tput cnorm
      echo -e "\n${DIM}已退出${RESET}"
      exit 0
      ;;
  esac
done