import type { Socket } from 'socket.io';
import { z } from 'zod';
import { MeetErrorCode, roomCodeSchema } from '@meet/shared';
import type { RoomManager } from '../../rooms/RoomManager';
import { validateEvent, verifyRoomMembership } from '../middleware/validation';

const mediaToggleSchema = z.object({
  roomId: roomCodeSchema,
  kind: z.enum(['audio', 'video', 'screenShare']),
  enabled: z.boolean(),
});

export function registerMediaHandlers(
  socket: Socket,
  roomManager: RoomManager,
): void {
  socket.on('media:toggle', (data: unknown) => {
    const validated = validateEvent(mediaToggleSchema, data);
    if (!validated.ok) {
      socket.emit('error', {
        code: MeetErrorCode.VALIDATION_ERROR,
        message: validated.error,
      });
      return;
    }

    const { roomId, kind, enabled } = validated.data;

    if (!verifyRoomMembership(socket.id, roomId, roomManager)) {
      socket.emit('error', {
        code: MeetErrorCode.VALIDATION_ERROR,
        message: 'roomId mismatch',
      });
      return;
    }

    const participant = roomManager.getParticipantBySocketId(socket.id);
    if (!participant) return;

    roomManager.updateMediaState(socket.id, kind, enabled);

    // 발신자 제외 브로드캐스트 (본인은 이미 로컬 상태를 알고 있음)
    socket.to(roomId).emit('media:peer-toggled', {
      userId: participant.userId,
      kind,
      enabled,
    });
  });
}
