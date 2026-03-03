#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
cd "$PROJECT_ROOT"

RED='\033[0;31m'; GREEN='\033[0;32m'; YELLOW='\033[1;33m'; NC='\033[0m'

echo -e "${GREEN}=== Simple Meet 개발 스택 시작 ===${NC}"

# 1. 사전 조건 확인
for cmd in turnserver nginx node pnpm; do
  if ! command -v "$cmd" &>/dev/null; then
    echo -e "${RED}ERROR: $cmd 설치 필요 (brew install $cmd)${NC}"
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

# 4. 서비스 시작 (백그라운드)
echo -e "${YELLOW}coturn 시작...${NC}"
bash scripts/start-coturn.sh &
COTURN_PID=$!

echo -e "${YELLOW}Nginx 시작...${NC}"
nginx -c "$PROJECT_ROOT/infra/nginx/nginx.conf" &
NGINX_PID=$!

echo -e "${YELLOW}시그널링 서버 시작...${NC}"
pnpm --filter @meet/signaling-server dev &
SIGNALING_PID=$!

echo -e "${YELLOW}Next.js 개발 서버 시작...${NC}"
pnpm --filter @meet/web dev &
NEXTJS_PID=$!

# 5. Ctrl+C로 전체 종료
cleanup() {
  echo -e "\n${YELLOW}전체 스택 종료 중...${NC}"
  kill $COTURN_PID $SIGNALING_PID $NEXTJS_PID 2>/dev/null
  nginx -s stop 2>/dev/null
  echo -e "${GREEN}종료 완료${NC}"
}
trap cleanup EXIT INT TERM

echo -e "${GREEN}=== 모든 서비스 시작 완료 ===${NC}"
echo "  Next.js:   https://localhost (via Nginx)"
echo "  Signaling: ws://localhost:4000 (via Nginx → wss://localhost/socket.io/)"
echo "  coturn:    stun/turn:localhost:3478"
echo ""
wait
