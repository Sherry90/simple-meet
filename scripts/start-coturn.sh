#!/usr/bin/env bash
set -euo pipefail

LAN_IP=$(ipconfig getifaddr en0 2>/dev/null \
      || ipconfig getifaddr en1 2>/dev/null \
      || echo "127.0.0.1")

PUBLIC_IP=$(curl -s --max-time 3 https://api.ipify.org 2>/dev/null \
         || echo "$LAN_IP")

TURN_SECRET="${TURN_SECRET:-local-dev-secret}"

echo "=== coturn 시작 ==="
echo "  LAN IP:    $LAN_IP"
echo "  PUBLIC IP: $PUBLIC_IP"
echo "  REALM:     meet.local"
echo "  PORT:      3478"
echo "  RELAY:     49152-65535"

turnserver \
  --listening-port=3478 \
  --listening-ip=0.0.0.0 \
  --external-ip="$PUBLIC_IP/$LAN_IP" \
  --realm=meet.local \
  --lt-cred-mech \
  --use-auth-secret \
  --static-auth-secret="$TURN_SECRET" \
  --allow-loopback-peers \
  --no-multicast-peers \
  --no-cli \
  --fingerprint \
  --log-file=stdout \
  --min-port=49152 \
  --max-port=65535 \
  --verbose
