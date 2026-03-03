#!/usr/bin/env bash
set -euo pipefail

CERT_DIR="$(cd "$(dirname "$0")/../infra/certs" && pwd)"
mkdir -p "$CERT_DIR"

mkcert -install

LAN_IP=$(ipconfig getifaddr en0 2>/dev/null \
      || ipconfig getifaddr en1 2>/dev/null \
      || echo "127.0.0.1")

cd "$CERT_DIR"
mkcert localhost 127.0.0.1 "$LAN_IP"

echo ""
echo "=== 인증서 생성 완료 ==="
echo "  인증서: $CERT_DIR/localhost+2.pem"
echo "  키:     $CERT_DIR/localhost+2-key.pem"
echo ""
echo "모바일에 CA 설치 (iOS):"
echo "  1. CA 파일: $(mkcert -CAROOT)/rootCA.pem"
echo "  2. AirDrop으로 iOS에 전송"
echo "  3. 설정 → 프로파일 설치"
echo "  4. 설정 → 일반 → 정보 → 인증서 신뢰 설정 → rootCA 활성화"
echo ""
echo "모바일에 CA 설치 (Android):"
echo "  1. rootCA.pem을 기기에 전송"
echo "  2. 설정 → 보안 → 인증서 설치 → CA 인증서"
