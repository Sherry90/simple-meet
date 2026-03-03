#!/usr/bin/env bash
set -euo pipefail

# ┌─────────────────────────────────────────────────────────┐
# │ 사전 조건:                                               │
# │ 1. https://www.duckdns.org 에서 도메인 등록               │
# │ 2. 토큰 발급                                             │
# │ 3. .env.infra 파일에 DUCKDNS_TOKEN, DUCKDNS_DOMAIN 설정  │
# └─────────────────────────────────────────────────────────┘

source "$(dirname "$0")/../.env.infra" 2>/dev/null || true

DUCKDNS_TOKEN="${DUCKDNS_TOKEN:?'.env.infra에 DUCKDNS_TOKEN 설정 필요'}"
DUCKDNS_DOMAIN="${DUCKDNS_DOMAIN:?'.env.infra에 DUCKDNS_DOMAIN 설정 필요'}"
DOMAIN="${DUCKDNS_DOMAIN}.duckdns.org"

echo "=== DuckDNS IP 갱신 ==="
curl -s "https://www.duckdns.org/update?domains=$DUCKDNS_DOMAIN&token=$DUCKDNS_TOKEN&ip="
echo ""

echo "=== Let's Encrypt 인증서 발급 ==="
DUCKDNS_CREDENTIALS="$(mktemp)"
echo "dns_duckdns_token = $DUCKDNS_TOKEN" > "$DUCKDNS_CREDENTIALS"
chmod 600 "$DUCKDNS_CREDENTIALS"

certbot certonly \
  --non-interactive \
  --agree-tos \
  --email "admin@${DOMAIN}" \
  --authenticator dns-duckdns \
  --dns-duckdns-credentials "$DUCKDNS_CREDENTIALS" \
  --dns-duckdns-propagation-seconds 60 \
  -d "$DOMAIN"

rm -f "$DUCKDNS_CREDENTIALS"

echo ""
echo "=== 인증서 발급 완료 ==="
echo "  fullchain: /etc/letsencrypt/live/$DOMAIN/fullchain.pem"
echo "  privkey:   /etc/letsencrypt/live/$DOMAIN/privkey.pem"
echo ""
echo "자동 갱신 cron (12시간마다):"
echo '  0 */12 * * * certbot renew --quiet && nginx -s reload'
