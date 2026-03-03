#!/usr/bin/env bash
set -euo pipefail

PROJECT_ROOT="$(cd "$(dirname "$0")/.." && pwd)"

echo "=== Nginx 설정 검증 ==="
nginx -t -c "$PROJECT_ROOT/infra/nginx/nginx.conf"

echo "=== Nginx 시작 ==="
nginx -c "$PROJECT_ROOT/infra/nginx/nginx.conf"
echo "Nginx 시작 완료"
