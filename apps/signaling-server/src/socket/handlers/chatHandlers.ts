import type { Server, Socket } from 'socket.io';
import { z } from 'zod';
import { MeetErrorCode, roomCodeSchema, chatMessageSchema } from '@meet/shared';
import type { RoomManager } from '../../rooms/RoomManager';
import { validateEvent, verifyRoomMembership } from '../middleware/validation';
import { checkRateLimit } from '../middleware/rateLimit';

const chatEventSchema = z.object({
  roomId: roomCodeSchema,
  content: chatMessageSchema,
  timestamp: z.number(),
});

export function registerChatHandlers(
  io: Server,
  socket: Socket,
  roomManager: RoomManager,
): void {
  socket.on('chat:message', (data: unknown) => {
    if (!checkRateLimit(socket, 'chat:message')) return;

    const validated = validateEvent(chatEventSchema, data);
    if (!validated.ok) {
      socket.emit('error', {
        code: MeetErrorCode.VALIDATION_ERROR,
        message: validated.error,
      });
      return;
    }

    const { roomId, content } = validated.data;

    if (!verifyRoomMembership(socket.id, roomId, roomManager)) {
      socket.emit('error', {
        code: MeetErrorCode.VALIDATION_ERROR,
        message: 'roomId mismatch',
      });
      return;
    }

    const participant = roomManager.getParticipantBySocketId(socket.id);
    if (!participant) return;

    // 발신자 포함 브로드캐스트 (io.in = 발신자 포함)
    io.in(roomId).emit('chat:message', {
      userId: participant.userId,
      displayName: participant.displayName,
      content,
      timestamp: Date.now(),
    });
  });
}
