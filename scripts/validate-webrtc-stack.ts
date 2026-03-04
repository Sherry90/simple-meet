// scripts/validate-webrtc-stack.ts
// 프론트엔드 의존 없음. coturn + signaling-server만 실행 중이면 됨.
import { chromium } from 'playwright';

const SIGNALING_URL = 'http://localhost:4000';
const ROOM_ID = 'TST-KR2';

// 브라우저에 주입할 최소 WebRTC 테스트 코드
const TEST_HTML = `
<!DOCTYPE html><html><head>
<script src="https://cdn.socket.io/4.7.4/socket.io.min.js"></script>
</head><body><script>
  const SIGNALING_URL = '${SIGNALING_URL}';
  const ROOM_ID = '${ROOM_ID}';
  const userId = crypto.randomUUID();
  const displayName = 'Peer_' + userId.slice(0, 4);

  window.__state = { connected: false, iceCandidates: [], error: null };

  const socket = io(SIGNALING_URL, { auth: { displayName } });
  let pc = null;

  socket.on('room:joined', async (data) => {
    window.__state.iceServers = data.iceServers;
    if (data.participants.length > 0) {
      const peer = data.participants[0];
      pc = createPC(data.iceServers, peer.userId);
      const offer = await pc.createOffer();
      await pc.setLocalDescription(offer);
      socket.emit('webrtc:offer', { roomId: ROOM_ID, targetUserId: peer.userId, sdp: pc.localDescription });
    }
  });

  socket.on('room:peer-joined', async (data) => {
    // 새 피어 입장 → 아직 PC 없으면 대기 (새 피어가 offer를 보냄)
  });

  socket.on('webrtc:offer', async (data) => {
    pc = createPC(window.__state.iceServers, data.fromUserId);
    await pc.setRemoteDescription(data.sdp);
    const answer = await pc.createAnswer();
    await pc.setLocalDescription(answer);
    socket.emit('webrtc:answer', { roomId: ROOM_ID, targetUserId: data.fromUserId, sdp: pc.localDescription });
  });

  socket.on('webrtc:answer', async (data) => {
    if (pc) await pc.setRemoteDescription(data.sdp);
  });

  socket.on('webrtc:ice', async (data) => {
    if (pc) await pc.addIceCandidate(data.candidate);
  });

  function createPC(iceServers, remoteUserId) {
    const pc = new RTCPeerConnection({ iceServers });
    pc.onicecandidate = (e) => {
      if (e.candidate) {
        window.__state.iceCandidates.push(e.candidate.candidate);
        socket.emit('webrtc:ice', { roomId: ROOM_ID, targetUserId: remoteUserId, candidate: e.candidate });
      }
    };
    pc.onconnectionstatechange = () => {
      if (pc.connectionState === 'connected') window.__state.connected = true;
    };
    pc.createDataChannel('test');
    return pc;
  }

  socket.emit('room:join', { roomId: ROOM_ID, userId, displayName });
</script></body></html>
`;

async function validateWebRTCStack() {
  const { createServer } = await import('http');
  const testServer = createServer((req, res) => {
    res.writeHead(200, { 'Content-Type': 'text/html' });
    res.end(TEST_HTML);
  });
  await new Promise<void>((r) => testServer.listen(0, r));
  const testPort = (testServer.address() as any).port;

  const browser = await chromium.launch();
  try {
    const [ctx1, ctx2] = await Promise.all([
      browser.newContext({ ignoreHTTPSErrors: true }),
      browser.newContext({ ignoreHTTPSErrors: true }),
    ]);
    const [page1, page2] = await Promise.all([ctx1.newPage(), ctx2.newPage()]);

    await page1.goto(`http://localhost:${testPort}`);
    await new Promise((r) => setTimeout(r, 1000)); // 첫 피어 입장 대기
    await page2.goto(`http://localhost:${testPort}`);

    // 두 피어 모두 'connected' 상태 대기 (30초 타임아웃)
    await Promise.all([
      page1.waitForFunction(
        () => (window as any).__state.connected === true,
        { timeout: 30_000 },
      ),
      page2.waitForFunction(
        () => (window as any).__state.connected === true,
        { timeout: 30_000 },
      ),
    ]);

    const [state1, state2] = await Promise.all([
      page1.evaluate(() => (window as any).__state),
      page2.evaluate(() => (window as any).__state),
    ]);

    const hasRelay = (cands: string[]) =>
      cands.some((c) => c.includes('typ relay'));
    const hasSrflx = (cands: string[]) =>
      cands.some((c) => c.includes('typ srflx'));

    console.log('✅ P2P 연결 성립');
    console.log(`   Peer1 ICE candidates: ${state1.iceCandidates.length}개`);
    console.log(
      `     srflx: ${hasSrflx(state1.iceCandidates)}, relay: ${hasRelay(state1.iceCandidates)}`,
    );
    console.log(`   Peer2 ICE candidates: ${state2.iceCandidates.length}개`);
    console.log(
      `     srflx: ${hasSrflx(state2.iceCandidates)}, relay: ${hasRelay(state2.iceCandidates)}`,
    );

    console.log('✅ 백엔드 인프라 검증 완료 — PART 2 진입 허용');
  } finally {
    await browser.close();
    testServer.close();
  }
}

validateWebRTCStack().catch((e) => {
  console.error('❌ 검증 실패:', e.message);
  process.exit(1);
});
