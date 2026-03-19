import { describe, it, expect, beforeEach } from 'vitest';
import { useRoomStore, initialRoomState, PeerInfo } from '@/stores/roomStore';
import { MeetErrorCode } from '@meet/shared';

function makePeer(overrides: Partial<PeerInfo> = {}): PeerInfo {
  return {
    userId: 'user-1',
    displayName: 'Alice',
    connectionState: 'new',
    iceConnectionState: 'new',
    isAudioEnabled: true,
    isVideoEnabled: true,
    isScreenSharing: false,
    streamId: null,
    isPolite: true,
    ...overrides,
  };
}

describe('roomStore', () => {
  beforeEach(() => {
    useRoomStore.setState(initialRoomState);
  });

  it('setRoom: roomId, myUserId, myDisplayName 설정', () => {
    useRoomStore.getState().setRoom('room-1', 'me-1', 'Me');
    const state = useRoomStore.getState();
    expect(state.roomId).toBe('room-1');
    expect(state.myUserId).toBe('me-1');
    expect(state.myDisplayName).toBe('Me');
  });

  it('addPeer: peers에 새 피어 추가, 초기 connectionState는 "new"', () => {
    const peer = makePeer();
    useRoomStore.getState().addPeer(peer);
    expect(useRoomStore.getState().peers['user-1']).toEqual(peer);
    expect(useRoomStore.getState().peers['user-1'].connectionState).toBe('new');
  });

  it('addPeer: 이미 존재하는 userId는 덮어쓰기', () => {
    useRoomStore.getState().addPeer(makePeer({ displayName: 'Alice' }));
    useRoomStore.getState().addPeer(makePeer({ displayName: 'Alice2' }));
    expect(useRoomStore.getState().peers['user-1'].displayName).toBe('Alice2');
  });

  it('removePeer: peers에서 제거', () => {
    useRoomStore.getState().addPeer(makePeer());
    useRoomStore.getState().removePeer('user-1');
    expect(useRoomStore.getState().peers['user-1']).toBeUndefined();
  });

  it('removePeer: 존재하지 않는 userId는 무시 (에러 없음)', () => {
    expect(() => useRoomStore.getState().removePeer('nonexistent')).not.toThrow();
  });

  it('setStreamId: 특정 피어의 streamId 업데이트', () => {
    useRoomStore.getState().addPeer(makePeer());
    useRoomStore.getState().setStreamId('user-1', 'stream-123');
    expect(useRoomStore.getState().peers['user-1'].streamId).toBe('stream-123');
  });

  it('setStreamId: 다른 피어의 상태는 변경되지 않음', () => {
    useRoomStore.getState().addPeer(makePeer({ userId: 'user-1' }));
    useRoomStore.getState().addPeer(makePeer({ userId: 'user-2', displayName: 'Bob' }));
    useRoomStore.getState().setStreamId('user-1', 'stream-123');
    expect(useRoomStore.getState().peers['user-2'].streamId).toBeNull();
  });

  it('updateConnectionState: 특정 피어만 업데이트', () => {
    useRoomStore.getState().addPeer(makePeer({ userId: 'user-1' }));
    useRoomStore.getState().addPeer(makePeer({ userId: 'user-2', displayName: 'Bob' }));
    useRoomStore.getState().updateConnectionState('user-1', 'connected');
    expect(useRoomStore.getState().peers['user-1'].connectionState).toBe('connected');
    expect(useRoomStore.getState().peers['user-2'].connectionState).toBe('new');
  });

  it('togglePeerMedia: audio/video 토글 정확히 반영', () => {
    useRoomStore.getState().addPeer(makePeer());
    useRoomStore.getState().togglePeerMedia('user-1', 'audio', false);
    expect(useRoomStore.getState().peers['user-1'].isAudioEnabled).toBe(false);
    useRoomStore.getState().togglePeerMedia('user-1', 'video', false);
    expect(useRoomStore.getState().peers['user-1'].isVideoEnabled).toBe(false);
  });

  it('togglePeerMedia: screenShare 토글 → PeerInfo.isScreenSharing 업데이트', () => {
    useRoomStore.getState().addPeer(makePeer());
    useRoomStore.getState().togglePeerMedia('user-1', 'screenShare', true);
    expect(useRoomStore.getState().peers['user-1'].isScreenSharing).toBe(true);
    useRoomStore.getState().togglePeerMedia('user-1', 'screenShare', false);
    expect(useRoomStore.getState().peers['user-1'].isScreenSharing).toBe(false);
  });

  it('setError: 에러 코드 저장, null로 초기화 가능', () => {
    useRoomStore.getState().setError(MeetErrorCode.ROOM_FULL);
    expect(useRoomStore.getState().error).toBe(MeetErrorCode.ROOM_FULL);
    useRoomStore.getState().setError(null);
    expect(useRoomStore.getState().error).toBeNull();
  });

  it('reset: 모든 필드 initialState로 복원', () => {
    useRoomStore.getState().setRoom('room-1', 'me-1', 'Me');
    useRoomStore.getState().addPeer(makePeer());
    useRoomStore.getState().setError(MeetErrorCode.ROOM_FULL);
    useRoomStore.getState().reset();
    const state = useRoomStore.getState();
    expect(state.roomId).toBeNull();
    expect(state.myUserId).toBeNull();
    expect(state.peers).toEqual({});
    expect(state.error).toBeNull();
  });
});
