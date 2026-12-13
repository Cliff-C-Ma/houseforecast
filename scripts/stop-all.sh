#!/usr/bin/env bash
set -uo pipefail

ROOT="$(cd "$(dirname "${BASH_SOURCE[0]}")/.." && pwd)"
PIDDIR="$ROOT/.pids"

echo "╔══════════════════════════════════════════════════════════════╗"
echo "║  PriceForcast · 一键停止                                      ║"
echo "╚══════════════════════════════════════════════════════════════╝"

services=("portal" "java-market" "python-bff" "ml-model")
ports=(3000 8080 8001 8000)

for i in "${!services[@]}"; do
  name="${services[$i]}"
  port="${ports[$i]}"
  pidfile="$PIDDIR/${name}.pid"

  if [ -f "$pidfile" ]; then
    pid=$(cat "$pidfile")
    if kill -0 "$pid" 2>/dev/null; then
      echo -n "  🛑  停止 $name (PID=$pid, 端口=$port) ... "
      kill "$pid" 2>/dev/null && sleep 1
      if kill -0 "$pid" 2>/dev/null; then
        kill -9 "$pid" 2>/dev/null
      fi
      echo "✅"
    else
      echo "  ⏭  $name (PID=$pid) 已不在运行"
    fi
    rm -f "$pidfile"
  else
    pids=$(lsof -ti:"$port" 2>/dev/null || true)
    if [ -n "$pids" ]; then
      echo -n "  🛑  清理残留 $name (端口=$port, PID=$pids) ... "
      echo "$pids" | xargs kill -9 2>/dev/null || true
      echo "✅"
    else
      echo "  ⏭  $name 未在运行"
    fi
  fi
done

echo ""
echo "🐳 Docker 容器清理..."
if docker ps -a --format '{{.Names}}' | grep -q '^priceforcast-ml-model$'; then
  echo -n "  🛑  停止 ml-model Docker 容器 ... "
  docker rm -f priceforcast-ml-model >/dev/null 2>&1 && echo "✅" || echo "❌"
else
  echo "  ⏭  ml-model Docker 容器不存在"
fi

echo ""
echo "🧹 残留端口检查..."
for port in 8000 8001 8080 3000; do
  pids=$(lsof -ti:"$port" 2>/dev/null || true)
  if [ -n "$pids" ]; then
    echo "  端口 $port 仍被占用 (PID: $pids)，强制清理..."
    echo "$pids" | xargs kill -9 2>/dev/null || true
  fi
done

rm -rf "$PIDDIR"
echo "✅ 全部服务已停止"