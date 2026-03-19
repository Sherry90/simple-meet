import {
  MeetErrorCode,
  MAX_PARTICIPANTS,
  joinDataSchema,
  displayNameSchema,
  roomCodeSchema,
} from '@meet/shared';

export interface ServerParticipant {
  socketId: string;
  userId: string;
  displayName: string;
  roomId: string;
  joinedAt: number;
  isAudioEnabled: boolean;
  isVideoEnabled: boolean;
  isScreenSharing: boolean;
}

export interface Room {
  roomId: string;
  participants: Map<string, ServerParticipant>; // key: socketId
  createdAt: number;
}

type JoinSuccess = {
  ok: true;
  room: Room;
  participant: ServerParticipant;
  existingPeers: ServerParticipant[];
  evictedSocketId?: string;
};
type JoinFailure = { ok: false; error: MeetErrorCode };
type JoinResult = JoinSuccess | JoinFailure;

type LeaveResult = {
  roomId: string;
  userId: string;
  remainingPeers: ServerParticipant[];
} | null;

export class RoomManager {
  private rooms = new Map<string, Room>();
  private socketToRoom = new Map<string, string>();

  join(
    socketId: string,
    data: { roomId: string; userId: string; displayName: string },
  ): JoinResult {
    // 1. roomId 검증
    const roomIdResult = roomCodeSchema.safeParse(data.roomId);
    if (!roomIdResult.success) {
      return { ok: false, error: MeetErrorCode.INVALID_ROOM_CODE };
    }

    // 2. displayName 검증
    const nameResult = displayNameSchema.safeParse(data.displayName);
    if (!nameResult.success) {
      return { ok: false, error: MeetErrorCode.INVALID_DISPLAY_NAME };
    }

    // 3. 이미 다른 방에 있으면 먼저 leave
    const existingRoomId = this.socketToRoom.get(socketId);
    if (existingRoomId && existingRoomId !== data.roomId) {
      this.leave(socketId);
    }

    // 4. 방이 없으면 자동 생성
    let room = this.rooms.get(data.roomId);
    if (!room) {
      room = {
        roomId: data.roomId,
        participants: new Map(),
        createdAt: Date.now(),
      };
      this.rooms.set(data.roomId, room);
    }

    // 5. 동일 socketId 중복 방지
    if (room.participants.has(socketId)) {
      const existing = room.participants.get(socketId)!;
      return {
        ok: true,
        room,
        participant: existing,
        existingPeers: [...room.participants.values()].filter(
          (p) => p.socketId !== socketId,
        ),
      };
    }

    // 6. 동일 userId 재연결 → 이전 participant evict
    let evictedSocketId: string | undefined;
    for (const p of room.participants.values()) {
      if (p.userId === data.userId) {
        evictedSocketId = p.socketId;
        room.participants.delete(p.socketId);
        this.socketToRoom.delete(p.socketId);
        break;
      }
    }

    // 7. 인원 초과 검사
    if (room.participants.size >= MAX_PARTICIPANTS) {
      return { ok: false, error: MeetErrorCode.ROOM_FULL };
    }

    // 8. existingPeers (본인 추가 전, evict된 피어 제외됨)
    const existingPeers = [...room.participants.values()];

    // 9. participant 생성 + 추가
    const participant: ServerParticipant = {
      socketId,
      userId: data.userId,
      displayName: nameResult.data,
      roomId: data.roomId,
      joinedAt: Date.now(),
      isAudioEnabled: true,
      isVideoEnabled: true,
      isScreenSharing: false,
    };
    room.participants.set(socketId, participant);

    // 10. socketToRoom 매핑
    this.socketToRoom.set(socketId, data.roomId);

    return { ok: true, room, participant, existingPeers, evictedSocketId };
  }

  leave(socketId: string): LeaveResult {
    const roomId = this.socketToRoom.get(socketId);
    if (!roomId) return null;

    const room = this.rooms.get(roomId);
    if (!room) {
      this.socketToRoom.delete(socketId);
      return null;
    }

    const participant = room.participants.get(socketId);
    if (!participant) {
      this.socketToRoom.delete(socketId);
      return null;
    }

    room.participants.delete(socketId);
    this.socketToRoom.delete(socketId);

    // 빈 방 삭제
    if (room.participants.size === 0) {
      this.rooms.delete(roomId);
    }

    return {
      roomId,
      userId: participant.userId,
      remainingPeers: [...room.participants.values()],
    };
  }

  cleanup(
    socketId: string,
  ): { roomId: string; userId: string; remainingPeers: ServerParticipant[] } | null {
    return this.leave(socketId);
  }

  getRoom(roomId: string): Room | undefined {
    return this.rooms.get(roomId);
  }

  getParticipantBySocketId(socketId: string): ServerParticipant | undefined {
    const roomId = this.socketToRoom.get(socketId);
    if (!roomId) return undefined;
    const room = this.rooms.get(roomId);
    if (!room) return undefined;
    return room.participants.get(socketId);
  }

  findSocketIdByUserId(roomId: string, userId: string): string | undefined {
    const room = this.rooms.get(roomId);
    if (!room) return undefined;
    for (const p of room.participants.values()) {
      if (p.userId === userId) return p.socketId;
    }
    return undefined;
  }

  getRoomCount(): number {
    return this.rooms.size;
  }

  getRoomIdBySocketId(socketId: string): string | undefined {
    return this.socketToRoom.get(socketId);
  }

  updateMediaState(
    socketId: string,
    kind: 'audio' | 'video' | 'screenShare',
    enabled: boolean,
  ): boolean {
    const participant = this.getParticipantBySocketId(socketId);
    if (!participant) return false;
    if (kind === 'audio') participant.isAudioEnabled = enabled;
    else if (kind === 'video') participant.isVideoEnabled = enabled;
    else if (kind === 'screenShare') participant.isScreenSharing = enabled;
    return true;
  }
}
