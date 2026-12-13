#!/usr/bin/env bash
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PIDDIR="$ROOT/.pids"
mkdir -p "$PIDDIR"

SERVICES=("ml-model" "python-bff" "java-market" "portal")
PORTS=(8000 8001 8080 3000)

current=0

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
  echo -e "${BOLD}║  PriceForcast · 停止服务                                       ║${RESET}"
  echo -e "${BOLD}╚══════════════════════════════════════════════════════════════╝${RESET}"
  echo ""

  for i in "${!SERVICES[@]}"; do
    name="${SERVICES[$i]}"
    port="${PORTS[$i]}"

    if service_status "$port"; then
      icon="${GREEN}●${RESET}"
      label="${GREEN}运行中${RESET}"
    else
      icon="○"
      label="${DIM}已停止${RESET}"
    fi

    if [ "$i" -eq "$current" ]; then
      echo -e "${CYAN}▶${RESET} ${BOLD}${name}${RESET}  ${label}  ${DIM}(:${port})${RESET}"
    else
      echo -e "  ${icon} ${name}  ${label}  ${DIM}(:${port})${RESET}"
    fi
  done

  echo ""
  echo -e "${DIM}─────────────────────────────────────────────────────────────${RESET}"
  echo -e "  ${CYAN}↑/↓${RESET} 选择    ${CYAN}Enter${RESET} 停止    ${CYAN}A${RESET} 全部停止    ${CYAN}Q${RESET} 退出"
  echo ""
}

stop_service() {
  local idx=$1
  local name="${SERVICES[$idx]}"
  local port="${PORTS[$idx]}"
  local pidfile="$PIDDIR/${name}.pid"

  if [ -f "$pidfile" ]; then
    local pid
    pid=$(cat "$pidfile")
    if kill -0 "$pid" 2>/dev/null; then
      echo -e "  🛑  ${BOLD}停止 ${name}${RESET} (PID=$pid, 端口=$port) ... "
      kill "$pid" 2>/dev/null && sleep 1
      if kill -0 "$pid" 2>/dev/null; then
        kill -9 "$pid" 2>/dev/null
      fi
      echo -e "  ${GREEN}✅ ${name} 已停止${RESET}"
    else
      echo -e "  ⏭  ${DIM}${name} (PID=$pid) 已不在运行${RESET}"
    fi
    rm -f "$pidfile"
  else
    local pids
    pids=$(lsof -ti:"$port" 2>/dev/null || true)
    if [ -n "$pids" ]; then
      echo -e "  🛑  ${BOLD}清理残留 ${name}${RESET} (端口=$port, PID=$pids) ... "
      echo "$pids" | xargs kill -9 2>/dev/null || true
      echo -e "  ${GREEN}✅ ${name} 已清理${RESET}"
    else
      echo -e "  ⏭  ${DIM}${name} 未在运行${RESET}"
    fi
  fi

  if [ "$name" = "ml-model" ]; then
    if docker ps -a --format '{{.Names}}' 2>/dev/null | grep -q '^priceforcast-ml-model$'; then
      echo -n "  🛑  Docker 容器 "
      docker rm -f priceforcast-ml-model >/dev/null 2>&1 && echo -e "${GREEN}✅ 已清理${RESET}"
    fi
  fi

  echo ""
  read -n 1 -s -r -p "按任意键返回菜单..."
}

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
      stop_service "$current"
      ;;
    [Aa])
      for i in "${!SERVICES[@]}"; do
        stop_service "$i"
      done
      rm -rf "$PIDDIR"
      echo ""
      echo -e "${GREEN}✅ 全部服务已停止${RESET}"
      echo ""
      read -n 1 -s -r -p "按任意键返回菜单..."
      ;;
    [Qq])
      tput cnorm
      echo -e "\n${DIM}已退出${RESET}"
      exit 0
      ;;
  esac
done