import type { Server } from 'socket.io';
import { displayNameSchema } from '@meet/shared';

export function registerAuthMiddleware(io: Server): void {
  io.use((socket, next) => {
    const { displayName } = socket.handshake.auth;
    const result = displayNameSchema.safeParse(displayName);
    if (!result.success) {
      return next(new Error('INVALID_DISPLAY_NAME'));
    }
    next();
  });
}
