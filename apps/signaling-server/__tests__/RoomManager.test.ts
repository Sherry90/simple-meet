import { describe, it, expect, beforeEach } from 'vitest';
import { RoomManager } from '../src/rooms/RoomManager';
import { MeetErrorCode, MAX_PARTICIPANTS } from '@meet/shared';

const VALID_ROOM = 'ABC-D23';
const makeJoinData = (overrides?: Partial<{ roomId: string; userId: string; displayName: string }>) => ({
  roomId: VALID_ROOM,
  userId: crypto.randomUUID(),
  displayName: 'TestUser',
  ...overrides,
});

describe('RoomManager', () => {
  let rm: RoomManager;

  beforeEach(() => {
    rm = new RoomManager();
  });

  it('join: 방이 없으면 자동 생성, existingPeers 빈 배열 반환', () => {
    const result = rm.join('s1', makeJoinData());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.existingPeers).toEqual([]);
    expect(result.room.roomId).toBe(VALID_ROOM);
  });

  it('join: 두 번째 참가자에게 첫 번째 참가자가 existingPeers로 반환', () => {
    const data1 = makeJoinData();
    rm.join('s1', data1);
    const result = rm.join('s2', makeJoinData());
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.existingPeers).toHaveLength(1);
    expect(result.existingPeers[0].userId).toBe(data1.userId);
  });

  it('join: MAX_PARTICIPANTS 초과 시 ROOM_FULL 에러 반환', () => {
    for (let i = 0; i < MAX_PARTICIPANTS; i++) {
      rm.join(`s${i}`, makeJoinData());
    }
    const result = rm.join('s-extra', makeJoinData());
    expect(result.ok).toBe(false);
    if (result.ok) return;
    expect(result.error).toBe(MeetErrorCode.ROOM_FULL);
  });

  it('join: 잘못된 roomId 형식에 INVALID_ROOM_CODE 에러 반환', () => {
    const result = rm.join('s1', makeJoinData({ roomId: 'bad' }));
    expect(result).toEqual({ ok: false, error: MeetErrorCode.INVALID_ROOM_CODE });
  });

  it('join: 빈 displayName에 INVALID_DISPLAY_NAME 에러 반환', () => {
    const result = rm.join('s1', makeJoinData({ displayName: '' }));
    expect(result).toEqual({ ok: false, error: MeetErrorCode.INVALID_DISPLAY_NAME });
  });

  it('join: 동일 socketId 중복 입장 방지', () => {
    const data = makeJoinData();
    rm.join('s1', data);
    const result = rm.join('s1', makeJoinData({ roomId: VALID_ROOM }));
    // 동일 socketId로 같은 방 재입장 시 기존 참가자 정보 반환
    expect(result.ok).toBe(true);
  });

  it('join: 동일 userId 다른 소켓으로 재연결 시 이전 participant evict 후 성공', () => {
    const userId = crypto.randomUUID();
    rm.join('s1', makeJoinData({ userId }));
    const result = rm.join('s2', makeJoinData({ userId }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.participant.socketId).toBe('s2');
    expect(result.evictedSocketId).toBe('s1');
  });

  it('join: evict 후 이전 socketId의 socketToRoom 매핑 제거', () => {
    const userId = crypto.randomUUID();
    rm.join('s1', makeJoinData({ userId }));
    rm.join('s2', makeJoinData({ userId }));
    expect(rm.getRoomIdBySocketId('s1')).toBeUndefined();
    expect(rm.getRoomIdBySocketId('s2')).toBe(VALID_ROOM);
  });

  it('join: evict된 socketId로 cleanup 시 null 반환', () => {
    const userId = crypto.randomUUID();
    rm.join('s1', makeJoinData({ userId }));
    rm.join('s2', makeJoinData({ userId }));
    expect(rm.cleanup('s1')).toBeNull();
  });

  it('join: evict 시 existingPeers에 evict된 피어 미포함', () => {
    const userId1 = crypto.randomUUID();
    const userId2 = crypto.randomUUID();
    rm.join('s1', makeJoinData({ userId: userId1 }));
    rm.join('s2', makeJoinData({ userId: userId2 }));
    // s1과 같은 userId로 s3이 재연결
    const result = rm.join('s3', makeJoinData({ userId: userId1 }));
    expect(result.ok).toBe(true);
    if (!result.ok) return;
    expect(result.existingPeers).toHaveLength(1);
    expect(result.existingPeers[0].userId).toBe(userId2);
    expect(result.evictedSocketId).toBe('s1');
  });

  it('join: 이미 다른 방에 있는 socketId는 기존 방에서 자동 leave 후 입장', () => {
    rm.join('s1', makeJoinData({ roomId: 'AAA-BBB' }));
    expect(rm.getRoomCount()).toBe(1);

    const result = rm.join('s1', makeJoinData({ roomId: 'CCC-DDD' }));
    expect(result.ok).toBe(true);
    // 기존 방(AAA-BBB)은 빈 방이므로 삭제됨
    expect(rm.getRoom('AAA-BBB')).toBeUndefined();
    expect(rm.getRoomIdBySocketId('s1')).toBe('CCC-DDD');
  });

  it('leave: 참가자 제거 후 remainingPeers 정확히 반환', () => {
    rm.join('s1', makeJoinData());
    const data2 = makeJoinData();
    rm.join('s2', data2);
    const result = rm.leave('s1');
    expect(result).not.toBeNull();
    expect(result!.remainingPeers).toHaveLength(1);
    expect(result!.remainingPeers[0].userId).toBe(data2.userId);
  });

  it('leave: 마지막 참가자 퇴장 시 방 자체 삭제', () => {
    rm.join('s1', makeJoinData());
    rm.leave('s1');
    expect(rm.getRoom(VALID_ROOM)).toBeUndefined();
    expect(rm.getRoomCount()).toBe(0);
  });

  it('leave: 존재하지 않는 socketId에 null 반환', () => {
    expect(rm.leave('nonexistent')).toBeNull();
  });

  it('cleanup: socketId로 방 찾아서 제거 (disconnect 시나리오)', () => {
    const data = makeJoinData();
    rm.join('s1', data);
    const result = rm.cleanup('s1');
    expect(result).not.toBeNull();
    expect(result!.userId).toBe(data.userId);
    expect(rm.getRoomCount()).toBe(0);
  });

  it('findSocketIdByUserId: userId → socketId 정확히 변환', () => {
    const data = makeJoinData();
    rm.join('s1', data);
    expect(rm.findSocketIdByUserId(VALID_ROOM, data.userId)).toBe('s1');
  });

  it('findSocketIdByUserId: 없는 userId에 undefined 반환', () => {
    expect(rm.findSocketIdByUserId(VALID_ROOM, 'nonexistent')).toBeUndefined();
  });

  it('getRoomCount: 빈 상태 0, 방 생성 후 1, 삭제 후 0', () => {
    expect(rm.getRoomCount()).toBe(0);
    rm.join('s1', makeJoinData());
    expect(rm.getRoomCount()).toBe(1);
    rm.leave('s1');
    expect(rm.getRoomCount()).toBe(0);
  });
});
