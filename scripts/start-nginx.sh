#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"
NGINX_CONF="$PROJECT_ROOT/infra/nginx/nginx.conf"

# 설정 문법 검증
nginx -t -c "$NGINX_CONF"
if [ $? -ne 0 ]; then
  echo "ERROR: Nginx 설정 문법 오류"
  exit 1
fi

# 기존 Nginx 중지 후 시작
nginx -s stop 2>/dev/null || true
sleep 0.5
nginx -c "$NGINX_CONF"
echo "Nginx 시작 완료 (443, 80)"
