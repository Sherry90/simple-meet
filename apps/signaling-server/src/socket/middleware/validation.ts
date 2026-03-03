import type { ZodType } from 'zod';
import type { RoomManager } from '../../rooms/RoomManager';

export function validateEvent<T>(
  schema: ZodType<T>,
  data: unknown,
): { ok: true; data: T } | { ok: false; error: string } {
  const result = schema.safeParse(data);
  if (!result.success) {
    return { ok: false, error: result.error.issues[0]?.message ?? 'Validation failed' };
  }
  return { ok: true, data: result.data };
}

export function verifyRoomMembership(
  socketId: string,
  roomId: string,
  roomManager: RoomManager,
): boolean {
  return roomManager.getRoomIdBySocketId(socketId) === roomId;
}
