import type { Server, Socket } from 'socket.io';
import { z } from 'zod';
import type { Participant } from '@meet/shared';
import { MeetErrorCode, joinDataSchema, roomCodeSchema } from '@meet/shared';
import type { RoomManager, ServerParticipant } from '../../rooms/RoomManager';
import { buildIceServers } from '../../utils/turnCredentials';
import { validateEvent, verifyRoomMembership } from '../middleware/validation';
import { checkRateLimit } from '../middleware/rateLimit';
import { logger } from '../../utils/logger';

const leaveDataSchema = z.object({
  roomId: roomCodeSchema,
});

function toParticipant(p: ServerParticipant, isPolite: boolean): Participant {
  return {
    userId: p.userId,
    displayName: p.displayName,
    isAudioEnabled: p.isAudioEnabled,
    isVideoEnabled: p.isVideoEnabled,
    joinedAt: p.joinedAt,
    isPolite,
  };
}

export function registerRoomHandlers(
  io: Server,
  socket: Socket,
  roomManager: RoomManager,
): void {
  const turnSecret = process.env.TURN_SECRET || 'local-dev-secret';
  const turnHost = process.env.TURN_HOST || '127.0.0.1';
  const turnPort = parseInt(process.env.TURN_PORT || '3478', 10);

  socket.on('room:join', (data: unknown) => {
    if (!checkRateLimit(socket, 'room:join')) return;

    const validated = validateEvent(joinDataSchema, data);
    if (!validated.ok) {
      socket.emit('error', {
        code: MeetErrorCode.VALIDATION_ERROR,
        message: validated.error,
      });
      return;
    }

    const joinData = validated.data;
    const result = roomManager.join(socket.id, joinData);
    if (!result.ok) {
      socket.emit('error', { code: result.error, message: result.error });
      return;
    }

    if (result.evictedSocketId) {
      const evictedSocket = io.sockets.sockets.get(result.evictedSocketId);
      if (evictedSocket) {
        evictedSocket.leave(result.room.roomId);
        evictedSocket.disconnect(true);
      }
    }

    socket.join(result.room.roomId);

    const iceServers = buildIceServers(turnSecret, turnHost, turnPort);

    // 기존 피어 = impolite (먼저 있었으므로)
    const participants = result.existingPeers.map((p) => toParticipant(p, false));
    // 신규 입장자 = polite
    const you = toParticipant(result.participant, true);

    socket.emit('room:joined', {
      roomId: result.room.roomId,
      participants,
      you,
      iceServers,
    });

    socket.to(result.room.roomId).emit('room:peer-joined', {
      participant: you,
    });

    logger.info(`[room:join] ${joinData.displayName} → ${joinData.roomId}`);
  });

  socket.on('room:leave', (data: unknown) => {
    const validated = validateEvent(leaveDataSchema, data);
    if (!validated.ok) {
      socket.emit('error', {
        code: MeetErrorCode.VALIDATION_ERROR,
        message: validated.error,
      });
      return;
    }

    if (!verifyRoomMembership(socket.id, validated.data.roomId, roomManager)) {
      socket.emit('error', {
        code: MeetErrorCode.VALIDATION_ERROR,
        message: 'roomId mismatch',
      });
      return;
    }

    const result = roomManager.leave(socket.id);
    if (result) {
      socket.leave(result.roomId);
      socket.to(result.roomId).emit('room:peer-left', { userId: result.userId });
      logger.info(`[room:leave] ${result.userId} ← ${result.roomId}`);
    }
  });
}
