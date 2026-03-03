import type { Server, Socket } from 'socket.io';
import { z } from 'zod';
import { MeetErrorCode, roomCodeSchema } from '@meet/shared';
import type { RoomManager } from '../../rooms/RoomManager';
import { validateEvent, verifyRoomMembership } from '../middleware/validation';

const webrtcSdpSchema = z.object({
  roomId: roomCodeSchema,
  targetUserId: z.string().min(1),
  sdp: z.object({
    type: z.string(),
    sdp: z.string().optional(),
  }),
});

const webrtcIceSchema = z.object({
  roomId: roomCodeSchema,
  targetUserId: z.string().min(1),
  candidate: z.record(z.unknown()),
});

export function registerWebrtcHandlers(
  io: Server,
  socket: Socket,
  roomManager: RoomManager,
): void {
  function relaySdp(
    eventName: 'webrtc:offer' | 'webrtc:answer',
    data: unknown,
  ) {
    const validated = validateEvent(webrtcSdpSchema, data);
    if (!validated.ok) {
      socket.emit('error', {
        code: MeetErrorCode.VALIDATION_ERROR,
        message: validated.error,
      });
      return;
    }

    const { roomId, targetUserId, sdp } = validated.data;

    if (!verifyRoomMembership(socket.id, roomId, roomManager)) {
      socket.emit('error', {
        code: MeetErrorCode.VALIDATION_ERROR,
        message: 'roomId mismatch',
      });
      return;
    }

    const targetSocketId = roomManager.findSocketIdByUserId(roomId, targetUserId);
    if (!targetSocketId) {
      socket.emit('error', {
        code: MeetErrorCode.PEER_NOT_FOUND,
        message: `Peer ${targetUserId} not found`,
      });
      return;
    }

    const sender = roomManager.getParticipantBySocketId(socket.id);
    if (!sender) return;

    io.to(targetSocketId).emit(eventName, { fromUserId: sender.userId, sdp });
  }

  function relayIce(data: unknown) {
    const validated = validateEvent(webrtcIceSchema, data);
    if (!validated.ok) {
      socket.emit('error', {
        code: MeetErrorCode.VALIDATION_ERROR,
        message: validated.error,
      });
      return;
    }

    const { roomId, targetUserId, candidate } = validated.data;

    if (!verifyRoomMembership(socket.id, roomId, roomManager)) {
      socket.emit('error', {
        code: MeetErrorCode.VALIDATION_ERROR,
        message: 'roomId mismatch',
      });
      return;
    }

    const targetSocketId = roomManager.findSocketIdByUserId(roomId, targetUserId);
    if (!targetSocketId) {
      socket.emit('error', {
        code: MeetErrorCode.PEER_NOT_FOUND,
        message: `Peer ${targetUserId} not found`,
      });
      return;
    }

    const sender = roomManager.getParticipantBySocketId(socket.id);
    if (!sender) return;

    io.to(targetSocketId).emit('webrtc:ice', { fromUserId: sender.userId, candidate });
  }

  socket.on('webrtc:offer', (data: unknown) => relaySdp('webrtc:offer', data));
  socket.on('webrtc:answer', (data: unknown) => relaySdp('webrtc:answer', data));
  socket.on('webrtc:ice', (data: unknown) => relayIce(data));
}
