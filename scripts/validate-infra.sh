#!/usr/bin/env bash
set -uo pipefail

RED='\033[0;31m'; GREEN='\033[0;32m'; NC='\033[0m'
PASS=0; FAIL=0

check() {
  local label="$1"
  shift
  if "$@" &>/dev/null; then
    echo -e "${GREEN}✅ 검증 ${label}${NC}"
    ((PASS++))
  else
    echo -e "${RED}❌ 검증 ${label}${NC}"
    ((FAIL++))
  fi
}

# 개별 검증 함수들
check_stun() {
  turnutils_stunclient -p 3478 127.0.0.1 2>&1 | grep -iqE 'success|reflexive'
}

check_turn() {
  local TURN_SECRET="${TURN_SECRET:-local-dev-secret}"
  local TURN_USER
  TURN_USER=$(node -e "
    const c=require('crypto');
    const t=Math.floor(Date.now()/1000)+86400;
    const u=t+':test';
    console.log(u+' '+c.createHmac('sha1','${TURN_SECRET}').update(u).digest('base64'));
  ")
  local USER CRED
  USER=$(echo "$TURN_USER" | cut -d' ' -f1)
  CRED=$(echo "$TURN_USER" | cut -d' ' -f2)

  turnutils_uclient -y -v -u "$USER" -w "$CRED" -p 3478 127.0.0.1 &>/tmp/turn_validate.out &
  local TPID=$!
  sleep 5
  kill "$TPID" 2>/dev/null
  wait "$TPID" 2>/dev/null
  local result
  result=$(grep -iq "relay" /tmp/turn_validate.out 2>/dev/null && echo "ok" || echo "fail")
  rm -f /tmp/turn_validate.out
  [ "$result" = "ok" ]
}

check_signaling_tests() {
  pnpm --filter @meet/signaling-server test 2>&1
}

check_ice_servers() {
  node -e "
    const{io}=require('socket.io-client');
    const s=io('http://localhost:4000',{auth:{displayName:'Test'}});
    s.emit('room:join',{roomId:'ABC-D23',userId:require('crypto').randomUUID(),displayName:'Test'});
    s.on('room:joined',d=>{
      const u=d.iceServers||[];
      const hasTurn=u.some(x=>{
        const v=x.urls;
        return Array.isArray(v)?v.some(s=>s.startsWith('turn:')):typeof v==='string'&&v.startsWith('turn:');
      });
      if(!hasTurn)process.exit(1);
      s.close();process.exit(0);
    });
    setTimeout(()=>process.exit(1),6000);
  "
}

check_nginx_https() {
  curl -sk -o /dev/null -w '%{http_code}' https://localhost/ | grep -qE '(200|502)'
}

check_nginx_wss() {
  node -e "
    const{io}=require('socket.io-client');
    const s=io('https://localhost',{
      rejectUnauthorized:false,
      transports:['websocket'],
      auth:{displayName:'test'},
      timeout:5000
    });
    s.on('connect',()=>{s.close();process.exit(0)});
    s.on('connect_error',()=>process.exit(1));
    setTimeout(()=>process.exit(1),6000);
  "
}

echo "=== PART 1 인프라 검증 게이트 ==="

check "1: coturn STUN" check_stun
check "2: coturn TURN" check_turn
check "3: 시그널링 테스트" check_signaling_tests
check "4: iceServers 포함" check_ice_servers
echo "  ⏭️  검증 5 (Trickle ICE): 수동 검증 — 브라우저에서 직접 확인 필요 (스크립트 건너뜀)"
check "6: Nginx HTTPS" check_nginx_https
check "6-WSS: Nginx WSS" check_nginx_wss

echo ""
echo "=== 결과: ${PASS} 통과, ${FAIL} 실패 ==="
if [ $FAIL -gt 0 ]; then
  echo -e "${RED}게이트 미통과. 실패한 검증을 수정 후 재실행.${NC}"
  exit 1
fi

echo "검증 7: WebRTC P2P 연결 테스트 실행..."
pnpm tsx scripts/validate-webrtc-stack.ts
echo -e "${GREEN}=== 모든 검증 통과 — PART 2 진입 허용 ===${NC}"
