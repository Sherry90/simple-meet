'use client';

import { useEffect, useRef, useCallback, useState } from 'react';
import { getSocket, disconnectSocket, type MeetSocket } from '@/lib/socket';
import { useRoomStore } from '@/stores/roomStore';
import { MeetErrorCode } from '@meet/shared';

interface UseSocketOptions {
  displayName: string;
  onReconnect?: () => void;
}

interface UseSocketReturn {
  socket: MeetSocket | null;
  isConnected: boolean;
}

export function useSocket({ displayName, onReconnect }: UseSocketOptions): UseSocketReturn {
  const [isConnected, setIsConnected] = useState(false);
  const [socket, setSocket] = useState<MeetSocket | null>(null);
  const onReconnectRef = useRef(onReconnect);
  onReconnectRef.current = onReconnect;

  useEffect(() => {
    if (!displayName) return;

    const s = getSocket(displayName);
    setSocket(s);

    const handleConnect = () => {
      setIsConnected(true);
    };

    const handleDisconnect = () => {
      setIsConnected(false);
    };

    const handleReconnect = () => {
      setIsConnected(true);
      onReconnectRef.current?.();
    };

    const handleConnectError = (err: Error) => {
      // auth 에러만 즉시 처리 (재시도해도 동일 결과)
      if (err.message === 'INVALID_DISPLAY_NAME') {
        useRoomStore.getState().setConnectionStatus('error');
        useRoomStore.getState().setError(MeetErrorCode.INVALID_DISPLAY_NAME);
        return;
      }
      // transport 에러는 무시 — Socket.IO 재연결 + RoomPage 타임아웃에 위임
    };

    const handleReconnectFailed = () => {
      useRoomStore.getState().setConnectionStatus('error');
      useRoomStore.getState().setError(MeetErrorCode.CONNECTION_FAILED);
    };

    s.on('connect', handleConnect);
    s.on('disconnect', handleDisconnect);
    s.on('connect_error', handleConnectError);
    s.io.on('reconnect', handleReconnect);
    s.io.on('reconnect_failed', handleReconnectFailed);

    if (s.connected) {
      setIsConnected(true);
    }

    return () => {
      s.off('connect', handleConnect);
      s.off('disconnect', handleDisconnect);
      s.off('connect_error', handleConnectError);
      s.io.off('reconnect', handleReconnect);
      s.io.off('reconnect_failed', handleReconnectFailed);
      disconnectSocket();
      setSocket(null);
    };
  }, [displayName]);

  return { socket, isConnected };
}
