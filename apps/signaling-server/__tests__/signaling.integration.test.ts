import { describe, it, expect, beforeAll, afterAll, beforeEach } from 'vitest';
import { createServer, type Server as HttpServer } from 'node:http';
import { Server as SocketIOServer } from 'socket.io';
import { io as ioc, type Socket as ClientSocket } from 'socket.io-client';
import { RoomManager } from '../src/rooms/RoomManager';
import { attachHandlers } from '../src/socket';
import { MeetErrorCode, MAX_PARTICIPANTS } from '@meet/shared';

const VALID_ROOM = 'ABC-D23';

function createClient(port: number, displayName: string): ClientSocket {
  return ioc(`http://localhost:${port}`, {
    auth: { displayName },
    forceNew: true,
    transports: ['websocket'],
  });
}

function waitForEvent<T>(socket: ClientSocket, event: string, timeout = 2000): Promise<T> {
  return new Promise((resolve, reject) => {
    const timer = setTimeout(() => reject(new Error(`Timeout waiting for ${event}`)), timeout);
    socket.once(event, (data: T) => {
      clearTimeout(timer);
      resolve(data);
    });
  });
}

describe('Socket.io signaling integration', () => {
  let httpServer: HttpServer;
  let io: SocketIOServer;
  let roomManager: RoomManager;
  let port: number;

  beforeAll(async () => {
    httpServer = createServer();
    roomManager = new RoomManager();
    io = new SocketIOServer(httpServer, {
      cors: { origin: '*' },
    });
    attachHandlers(io, roomManager);
    await new Promise<void>((r) => httpServer.listen(0, r));
    port = (httpServer.address() as any).port;
  });

  afterAll(async () => {
    io.disconnectSockets(true);
    io.close();
    await new Promise<void>((r) => httpServer.close(() => r()));
  });

  // 각 테스트 후 방 정리
  beforeEach(() => {
    // RoomManager를 새로 만들 수 없으므로 (attachHandlers에서 참조 유지)
    // 테스트 간 격리는 고유한 roomId로 보장
  });

  it('auth 미들웨어: displayName 없으면 연결 거부', async () => {
    const client = ioc(`http://localhost:${port}`, {
      auth: {},
      forceNew: true,
      transports: ['websocket'],
    });
    const error = await new Promise<Error>((resolve) => {
      client.on('connect_error', resolve);
    });
    expect(error.message).toContain('INVALID_DISPLAY_NAME');
    client.close();
  });

  it('room:join → room:joined: 첫 참가자에게 빈 participants 배열', async () => {
    const client = createClient(port, 'Alice');
    await waitForEvent(client, 'connect');

    const userId = crypto.randomUUID();
    client.emit('room:join', { roomId: VALID_ROOM, userId, displayName: 'Alice' });

    const data = await waitForEvent<any>(client, 'room:joined');
    expect(data.roomId).toBe(VALID_ROOM);
    expect(data.participants).toHaveLength(0);
    expect(data.you.userId).toBe(userId);
    expect(data.you.isPolite).toBe(true);

    client.close();
  });

  it('room:join → room:joined: 두 번째 참가자에게 첫 참가자 포함된 participants', async () => {
    const roomId = 'AAA-BBB';
    const clientA = createClient(port, 'Alice');
    const clientB = createClient(port, 'Bob');
    await Promise.all([
      waitForEvent(clientA, 'connect'),
      waitForEvent(clientB, 'connect'),
    ]);

    const userIdA = crypto.randomUUID();
    clientA.emit('room:join', { roomId, userId: userIdA, displayName: 'Alice' });
    await waitForEvent(clientA, 'room:joined');

    const userIdB = crypto.randomUUID();
    clientB.emit('room:join', { roomId, userId: userIdB, displayName: 'Bob' });
    const dataB = await waitForEvent<any>(clientB, 'room:joined');

    expect(dataB.participants).toHaveLength(1);
    expect(dataB.participants[0].userId).toBe(userIdA);

    clientA.close();
    clientB.close();
  });

  it('room:join → room:joined: iceServers 배열에 STUN + TURN 포함', async () => {
    const client = createClient(port, 'Alice');
    await waitForEvent(client, 'connect');

    client.emit('room:join', {
      roomId: 'CCC-DDD',
      userId: crypto.randomUUID(),
      displayName: 'Alice',
    });
    const data = await waitForEvent<any>(client, 'room:joined');

    expect(Array.isArray(data.iceServers)).toBe(true);
    const hasStun = data.iceServers.some((s: any) =>
      (typeof s.urls === 'string' ? [s.urls] : s.urls).some((u: string) => u.startsWith('stun:')),
    );
    const hasTurn = data.iceServers.some((s: any) =>
      (typeof s.urls === 'string' ? [s.urls] : s.urls).some((u: string) => u.startsWith('turn:')),
    );
    expect(hasStun).toBe(true);
    expect(hasTurn).toBe(true);

    client.close();
  });

  it('room:join → room:peer-joined: 기존 참가자에게 새 피어 알림', async () => {
    const roomId = 'EEE-FFF';
    const clientA = createClient(port, 'Alice');
    const clientB = createClient(port, 'Bob');
    await Promise.all([
      waitForEvent(clientA, 'connect'),
      waitForEvent(clientB, 'connect'),
    ]);

    clientA.emit('room:join', { roomId, userId: crypto.randomUUID(), displayName: 'Alice' });
    await waitForEvent(clientA, 'room:joined');

    const peerJoinedPromise = waitForEvent<any>(clientA, 'room:peer-joined');
    const userIdB = crypto.randomUUID();
    clientB.emit('room:join', { roomId, userId: userIdB, displayName: 'Bob' });

    const peerData = await peerJoinedPromise;
    expect(peerData.participant.userId).toBe(userIdB);
    expect(peerData.participant.displayName).toBe('Bob');

    clientA.close();
    clientB.close();
  });

  it('room:peer-joined의 participant.isPolite === true 확인', async () => {
    const roomId = 'GGG-HHH';
    const clientA = createClient(port, 'Alice');
    const clientB = createClient(port, 'Bob');
    await Promise.all([
      waitForEvent(clientA, 'connect'),
      waitForEvent(clientB, 'connect'),
    ]);

    clientA.emit('room:join', { roomId, userId: crypto.randomUUID(), displayName: 'Alice' });
    await waitForEvent(clientA, 'room:joined');

    const peerJoinedPromise = waitForEvent<any>(clientA, 'room:peer-joined');
    clientB.emit('room:join', { roomId, userId: crypto.randomUUID(), displayName: 'Bob' });

    const peerData = await peerJoinedPromise;
    expect(peerData.participant.isPolite).toBe(true);

    clientA.close();
    clientB.close();
  });

  it('webrtc:offer → targetUserId에게만 전달, fromUserId 포함', async () => {
    const roomId = 'JJJ-KKK';
    const clientA = createClient(port, 'Alice');
    const clientB = createClient(port, 'Bob');
    await Promise.all([
      waitForEvent(clientA, 'connect'),
      waitForEvent(clientB, 'connect'),
    ]);

    const userIdA = crypto.randomUUID();
    const userIdB = crypto.randomUUID();
    clientA.emit('room:join', { roomId, userId: userIdA, displayName: 'Alice' });
    await waitForEvent(clientA, 'room:joined');
    clientB.emit('room:join', { roomId, userId: userIdB, displayName: 'Bob' });
    await waitForEvent(clientB, 'room:joined');

    const offerPromise = waitForEvent<any>(clientB, 'webrtc:offer');
    const fakeSdp = { type: 'offer', sdp: 'fake-sdp' };
    clientA.emit('webrtc:offer', { roomId, targetUserId: userIdB, sdp: fakeSdp });

    const offerData = await offerPromise;
    expect(offerData.fromUserId).toBe(userIdA);
    expect(offerData.sdp).toEqual(fakeSdp);

    clientA.close();
    clientB.close();
  });

  it('webrtc:answer → targetUserId에게만 전달, fromUserId 포함', async () => {
    const roomId = 'LLL-MMM';
    const clientA = createClient(port, 'Alice');
    const clientB = createClient(port, 'Bob');
    await Promise.all([
      waitForEvent(clientA, 'connect'),
      waitForEvent(clientB, 'connect'),
    ]);

    const userIdA = crypto.randomUUID();
    const userIdB = crypto.randomUUID();
    clientA.emit('room:join', { roomId, userId: userIdA, displayName: 'Alice' });
    await waitForEvent(clientA, 'room:joined');
    clientB.emit('room:join', { roomId, userId: userIdB, displayName: 'Bob' });
    await waitForEvent(clientB, 'room:joined');

    const answerPromise = waitForEvent<any>(clientA, 'webrtc:answer');
    const fakeSdp = { type: 'answer', sdp: 'fake-answer' };
    clientB.emit('webrtc:answer', { roomId, targetUserId: userIdA, sdp: fakeSdp });

    const answerData = await answerPromise;
    expect(answerData.fromUserId).toBe(userIdB);
    expect(answerData.sdp).toEqual(fakeSdp);

    clientA.close();
    clientB.close();
  });

  it('webrtc:ice → targetUserId에게만 전달, fromUserId 포함', async () => {
    const roomId = 'NNN-PPP';
    const clientA = createClient(port, 'Alice');
    const clientB = createClient(port, 'Bob');
    await Promise.all([
      waitForEvent(clientA, 'connect'),
      waitForEvent(clientB, 'connect'),
    ]);

    const userIdA = crypto.randomUUID();
    const userIdB = crypto.randomUUID();
    clientA.emit('room:join', { roomId, userId: userIdA, displayName: 'Alice' });
    await waitForEvent(clientA, 'room:joined');
    clientB.emit('room:join', { roomId, userId: userIdB, displayName: 'Bob' });
    await waitForEvent(clientB, 'room:joined');

    const icePromise = waitForEvent<any>(clientB, 'webrtc:ice');
    const fakeCandidate = { candidate: 'fake-candidate', sdpMLineIndex: 0 };
    clientA.emit('webrtc:ice', { roomId, targetUserId: userIdB, candidate: fakeCandidate });

    const iceData = await icePromise;
    expect(iceData.fromUserId).toBe(userIdA);
    expect(iceData.candidate).toEqual(fakeCandidate);

    clientA.close();
    clientB.close();
  });

  it('webrtc:offer → 존재하지 않는 targetUserId에 PEER_NOT_FOUND 에러', async () => {
    const roomId = 'QQQ-RRR';
    const client = createClient(port, 'Alice');
    await waitForEvent(client, 'connect');

    client.emit('room:join', { roomId, userId: crypto.randomUUID(), displayName: 'Alice' });
    await waitForEvent(client, 'room:joined');

    const errorPromise = waitForEvent<any>(client, 'error');
    client.emit('webrtc:offer', {
      roomId,
      targetUserId: 'nonexistent-user',
      sdp: { type: 'offer', sdp: 'fake' },
    });

    const errorData = await errorPromise;
    expect(errorData.code).toBe(MeetErrorCode.PEER_NOT_FOUND);

    client.close();
  });

  it('disconnect → room:peer-left를 남은 참가자에게 전달', async () => {
    const roomId = 'SSS-TTT';
    const clientA = createClient(port, 'Alice');
    const clientB = createClient(port, 'Bob');
    await Promise.all([
      waitForEvent(clientA, 'connect'),
      waitForEvent(clientB, 'connect'),
    ]);

    const userIdB = crypto.randomUUID();
    clientA.emit('room:join', { roomId, userId: crypto.randomUUID(), displayName: 'Alice' });
    await waitForEvent(clientA, 'room:joined');
    clientB.emit('room:join', { roomId, userId: userIdB, displayName: 'Bob' });
    await waitForEvent(clientB, 'room:joined');

    const peerLeftPromise = waitForEvent<any>(clientA, 'room:peer-left');
    clientB.close();

    const leftData = await peerLeftPromise;
    expect(leftData.userId).toBe(userIdB);

    clientA.close();
  });

  it('MAX_PARTICIPANTS 초과 join → error ROOM_FULL', async () => {
    const roomId = 'UUU-VVV';
    const clients: ClientSocket[] = [];

    // MAX_PARTICIPANTS명 입장
    for (let i = 0; i < MAX_PARTICIPANTS; i++) {
      const c = createClient(port, `User${i}`);
      await waitForEvent(c, 'connect');
      c.emit('room:join', { roomId, userId: crypto.randomUUID(), displayName: `User${i}` });
      await waitForEvent(c, 'room:joined');
      clients.push(c);
    }

    // 초과 입장 시도
    const extra = createClient(port, 'Extra');
    await waitForEvent(extra, 'connect');
    const errorPromise = waitForEvent<any>(extra, 'error');
    extra.emit('room:join', { roomId, userId: crypto.randomUUID(), displayName: 'Extra' });
    const errorData = await errorPromise;
    expect(errorData.code).toBe(MeetErrorCode.ROOM_FULL);

    extra.close();
    clients.forEach((c) => c.close());
  });

  it('chat:message → 같은 방 참가자에게 브로드캐스트 (발신자 포함)', async () => {
    const roomId = 'WWW-XXX';
    const clientA = createClient(port, 'Alice');
    const clientB = createClient(port, 'Bob');
    await Promise.all([
      waitForEvent(clientA, 'connect'),
      waitForEvent(clientB, 'connect'),
    ]);

    const userIdA = crypto.randomUUID();
    clientA.emit('room:join', { roomId, userId: userIdA, displayName: 'Alice' });
    await waitForEvent(clientA, 'room:joined');
    clientB.emit('room:join', { roomId, userId: crypto.randomUUID(), displayName: 'Bob' });
    await waitForEvent(clientB, 'room:joined');

    const msgPromiseA = waitForEvent<any>(clientA, 'chat:message');
    const msgPromiseB = waitForEvent<any>(clientB, 'chat:message');
    clientA.emit('chat:message', { roomId, content: 'Hello!', timestamp: Date.now() });

    const [msgA, msgB] = await Promise.all([msgPromiseA, msgPromiseB]);
    expect(msgA.content).toBe('Hello!');
    expect(msgA.userId).toBe(userIdA);
    expect(msgB.content).toBe('Hello!');

    clientA.close();
    clientB.close();
  });

  it('chat:message 500ms 레이트리밋 → RATE_LIMITED 에러', async () => {
    const roomId = 'YYY-ZZZ';
    const client = createClient(port, 'Alice');
    await waitForEvent(client, 'connect');

    client.emit('room:join', { roomId, userId: crypto.randomUUID(), displayName: 'Alice' });
    await waitForEvent(client, 'room:joined');

    // 첫 메시지 (통과)
    client.emit('chat:message', { roomId, content: 'msg1', timestamp: Date.now() });
    await waitForEvent(client, 'chat:message');

    // 즉시 두 번째 메시지 (레이트 리밋)
    const errorPromise = waitForEvent<any>(client, 'error');
    client.emit('chat:message', { roomId, content: 'msg2', timestamp: Date.now() });
    const errorData = await errorPromise;
    expect(errorData.code).toBe(MeetErrorCode.RATE_LIMITED);

    client.close();
  });

  it('media:toggle → media:peer-toggled 브로드캐스트', async () => {
    const roomId = 'M2A-B3C';
    const clientA = createClient(port, 'Alice');
    const clientB = createClient(port, 'Bob');
    await Promise.all([
      waitForEvent(clientA, 'connect'),
      waitForEvent(clientB, 'connect'),
    ]);

    const userIdA = crypto.randomUUID();
    clientA.emit('room:join', { roomId, userId: userIdA, displayName: 'Alice' });
    await waitForEvent(clientA, 'room:joined');
    clientB.emit('room:join', { roomId, userId: crypto.randomUUID(), displayName: 'Bob' });
    await waitForEvent(clientB, 'room:joined');

    const togglePromise = waitForEvent<any>(clientB, 'media:peer-toggled');
    clientA.emit('media:toggle', { roomId, kind: 'audio', enabled: false });

    const toggleData = await togglePromise;
    expect(toggleData.userId).toBe(userIdA);
    expect(toggleData.kind).toBe('audio');
    expect(toggleData.enabled).toBe(false);

    clientA.close();
    clientB.close();
  });

  it('webrtc:offer에 잘못된 roomId → VALIDATION_ERROR (교차 검증)', async () => {
    const roomId = 'V4D-E5F';
    const client = createClient(port, 'Alice');
    await waitForEvent(client, 'connect');

    client.emit('room:join', { roomId, userId: crypto.randomUUID(), displayName: 'Alice' });
    await waitForEvent(client, 'room:joined');

    const errorPromise = waitForEvent<any>(client, 'error');
    // 다른 roomId로 offer 전송
    client.emit('webrtc:offer', {
      roomId: 'ZZZ-ZZZ',
      targetUserId: 'someone',
      sdp: { type: 'offer', sdp: 'fake' },
    });
    const errorData = await errorPromise;
    expect(errorData.code).toBe(MeetErrorCode.VALIDATION_ERROR);

    client.close();
  });

  it('room:leave → 서버가 socketToRoom에서 제거', async () => {
    const roomId = 'G6H-J7K';
    const clientA = createClient(port, 'Alice');
    const clientB = createClient(port, 'Bob');
    await Promise.all([
      waitForEvent(clientA, 'connect'),
      waitForEvent(clientB, 'connect'),
    ]);

    const userIdA = crypto.randomUUID();
    clientA.emit('room:join', { roomId, userId: userIdA, displayName: 'Alice' });
    await waitForEvent(clientA, 'room:joined');
    clientB.emit('room:join', { roomId, userId: crypto.randomUUID(), displayName: 'Bob' });
    await waitForEvent(clientB, 'room:joined');

    const peerLeftPromise = waitForEvent<any>(clientB, 'room:peer-left');
    clientA.emit('room:leave', { roomId });
    const leftData = await peerLeftPromise;
    expect(leftData.userId).toBe(userIdA);

    // leave 후 webrtc:offer 시도 → VALIDATION_ERROR (roomId mismatch)
    const errorPromise = waitForEvent<any>(clientA, 'error');
    clientA.emit('webrtc:offer', {
      roomId,
      targetUserId: 'someone',
      sdp: { type: 'offer', sdp: 'fake' },
    });
    const errorData = await errorPromise;
    expect(errorData.code).toBe(MeetErrorCode.VALIDATION_ERROR);

    clientA.close();
    clientB.close();
  });
});
