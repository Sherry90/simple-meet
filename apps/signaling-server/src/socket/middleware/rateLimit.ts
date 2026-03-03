import { MeetErrorCode, CHAT_RATE_LIMIT_MS } from '@meet/shared';
import type { Socket } from 'socket.io';

const rateLimits: Record<string, number> = {
  'chat:message': CHAT_RATE_LIMIT_MS,
  'room:join': 2000,
};

// socketId → eventName → lastTimestamp
const lastEventTime = new Map<string, Map<string, number>>();

export function checkRateLimit(
  socket: Socket,
  eventName: string,
): boolean {
  const limit = rateLimits[eventName];
  if (!limit) return true; // 제한 없는 이벤트

  let socketTimestamps = lastEventTime.get(socket.id);
  if (!socketTimestamps) {
    socketTimestamps = new Map();
    lastEventTime.set(socket.id, socketTimestamps);
  }

  const now = Date.now();
  const lastTime = socketTimestamps.get(eventName) ?? 0;
  if (now - lastTime < limit) {
    socket.emit('error', {
      code: MeetErrorCode.RATE_LIMITED,
      message: `Rate limited: ${eventName} (${limit}ms interval)`,
    });
    return false;
  }

  socketTimestamps.set(eventName, now);
  return true;
}

export function cleanupRateLimit(socketId: string): void {
  lastEventTime.delete(socketId);
}
