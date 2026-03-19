import { io, Socket } from 'socket.io-client';
import type { ClientToServerEvents, ServerToClientEvents } from '@meet/shared';

export type MeetSocket = Socket<ServerToClientEvents, ClientToServerEvents>;

const SIGNALING_URL = process.env.NEXT_PUBLIC_SIGNALING_URL ?? 'https://localhost';

let socket: MeetSocket | null = null;
let currentDisplayName: string | null = null;

export function getSocket(displayName: string): MeetSocket {
  if (typeof window === 'undefined') {
    throw new Error('Socket.io client is not available on server side');
  }

  // If displayName changed, disconnect old socket and create new one
  if (socket && currentDisplayName !== displayName) {
    socket.disconnect();
    socket = null;
    currentDisplayName = null;
  }

  if (socket?.connected) return socket;

  if (socket && !socket.connected) {
    // Socket exists but disconnected — reconnect with same config
    socket.connect();
    return socket;
  }

  currentDisplayName = displayName;
  socket = io(SIGNALING_URL, {
    auth: { displayName },
    reconnection: true,
    reconnectionAttempts: 5,
    reconnectionDelay: 1000,
    reconnectionDelayMax: 5000,
    transports: ['websocket'],
  }) as MeetSocket;

  return socket;
}

export function disconnectSocket() {
  if (socket) {
    socket.disconnect();
    socket = null;
    currentDisplayName = null;
  }
}
