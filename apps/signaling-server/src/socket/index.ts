import type { Server } from 'socket.io';
import type { RoomManager } from '../rooms/RoomManager';
import { registerAuthMiddleware } from './middleware/auth';
import { cleanupRateLimit } from './middleware/rateLimit';
import { registerRoomHandlers } from './handlers/roomHandlers';
import { registerWebrtcHandlers } from './handlers/webrtcHandlers';
import { registerChatHandlers } from './handlers/chatHandlers';
import { registerMediaHandlers } from './handlers/mediaHandlers';
import { logger } from '../utils/logger';

export function attachHandlers(io: Server, roomManager: RoomManager): void {
  registerAuthMiddleware(io);

  io.on('connection', (socket) => {
    logger.info(`[connect] ${socket.id}`);

    registerRoomHandlers(io, socket, roomManager);
    registerWebrtcHandlers(io, socket, roomManager);
    registerChatHandlers(io, socket, roomManager);
    registerMediaHandlers(socket, roomManager);

    socket.on('disconnect', () => {
      const result = roomManager.cleanup(socket.id);
      if (result) {
        socket.to(result.roomId).emit('room:peer-left', { userId: result.userId });
        logger.info(`[disconnect] ${result.userId} ← ${result.roomId}`);
      }
      cleanupRateLimit(socket.id);
    });
  });
}
