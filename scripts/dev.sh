#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PROJECT_ROOT"

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; NC='\033[0m'

echo -e "${GREEN}=== Simple Meet 개발 스택 시작 ===${NC}"

# 1. 사전 조건 확인 (nginx, coturn은 선택)
for cmd in node pnpm; do
  if ! command -v "$cmd" &>/dev/null; then
    echo -e "${RED}ERROR: $cmd 설치 필요${NC}"
    exit 1
  fi
done

# 2. 의존성 설치 (필요시)
if [ ! -d "node_modules" ]; then
  echo -e "${YELLOW}의존성 설치 중...${NC}"
  pnpm install
fi

# 3. shared 패키지 빌드
echo -e "${YELLOW}shared 패키지 빌드...${NC}"
pnpm --filter @meet/shared build

PIDS=()

# 4-a. coturn (선택)
if command -v turnserver &>/dev/null; then
  echo -e "${YELLOW}coturn 시작...${NC}"
  bash scripts/start-coturn.sh &
  PIDS+=($!)
else
  echo -e "${YELLOW}[SKIP] coturn 미설치 — TURN 릴레이 없이 진행${NC}"
fi

# 4-b. Nginx (포트 충돌 검사 후 선택적 시작)
NGINX_RUNNING=false
if command -v nginx &>/dev/null; then
  if lsof -i :443 -sTCP:LISTEN &>/dev/null; then
    echo -e "${YELLOW}[SKIP] 포트 443 이미 사용 중 — Nginx 없이 직접 연결 모드${NC}"
  else
    echo -e "${YELLOW}Nginx 시작...${NC}"
    nginx -c "$PROJECT_ROOT/infra/nginx/nginx.conf"
    NGINX_RUNNING=true
  fi
else
  echo -e "${YELLOW}[SKIP] nginx 미설치 — 직접 연결 모드${NC}"
fi

# 4-c. 시그널링 서버
echo -e "${YELLOW}시그널링 서버 시작...${NC}"
pnpm --filter @meet/signaling-server dev &
PIDS+=($!)

# 4-d. Next.js
echo -e "${YELLOW}Next.js 개발 서버 시작...${NC}"
pnpm --filter @meet/web dev &
PIDS+=($!)

# 5. Ctrl+C로 전체 종료
cleanup() {
  echo -e "\n${YELLOW}전체 스택 종료 중...${NC}"
  for pid in "${PIDS[@]}"; do
    kill "$pid" 2>/dev/null
  done
  if [ "$NGINX_RUNNING" = true ]; then
    nginx -s stop 2>/dev/null
  fi
  echo -e "${GREEN}종료 완료${NC}"
}
trap cleanup EXIT INT TERM

echo ""
echo -e "${GREEN}=== 모든 서비스 시작 완료 ===${NC}"
if [ "$NGINX_RUNNING" = true ]; then
  echo "  Next.js:   https://localhost (via Nginx)"
  echo "  Signaling: wss://localhost/socket.io/ (via Nginx)"
else
  echo "  Next.js:   http://localhost:3000"
  echo "  Signaling: http://localhost:4000 (직접 연결)"
fi
echo "  coturn:    stun/turn:localhost:3478"
echo ""
wait
