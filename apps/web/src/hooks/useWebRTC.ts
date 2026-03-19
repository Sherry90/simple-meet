'use client';

import { useRef, useCallback, useState, useEffect } from 'react';
import { useSocket } from './useSocket';
import { useLocalMedia } from './useLocalMedia';
import { usePeerConnection } from './usePeerConnection';
import { useSignaling } from './useSignaling';
import { useScreenShare } from './useScreenShare';
import { useRoomStore } from '@/stores/roomStore';
import { useMediaStore } from '@/stores/mediaStore';
import { useChatStore } from '@/stores/chatStore';
import { MESSAGE_MAX_LENGTH, CHAT_RATE_LIMIT_MS } from '@meet/shared';

interface UseWebRTCReturn {
  connectionStatus: ReturnType<typeof useRoomStore.getState>['connectionStatus'];
  joinRoom(roomId: string, displayName: string): void;
  leaveRoom(): void;
  toggleMute(): void;
  toggleVideo(): void;
  startScreenShare(): Promise<void>;
  stopScreenShare(): void;
  sendMessage(content: string): void;
  startMedia(constraints?: MediaStreamConstraints): Promise<void>;
  switchAudioDevice(deviceId: string): Promise<void>;
  switchVideoDevice(deviceId: string): Promise<void>;
}

export function useWebRTC(): UseWebRTCReturn {
  const [displayName, setDisplayName] = useState('');
  const pendingJoinRef = useRef<{ roomId: string; userId: string; displayName: string } | null>(null);
  const iceServersRef = useRef<RTCIceServer[]>([]);
  const lastChatTimeRef = useRef(0);

  const connectionStatus = useRoomStore((s) => s.connectionStatus);

  const {
    peerRefs,
    createPeerConnection,
    addLocalTracksToPC,
    cleanupPeer,
    cleanupAllPeers,
    setupPCSocketHandlers,
  } = usePeerConnection();

  const {
    localStreamRef,
    startMedia,
    toggleAudio,
    toggleVideo,
    switchAudioDevice,
    switchVideoDevice,
    stopMedia,
  } = useLocalMedia({ peerRefs });

  const socketRef = useRef<ReturnType<typeof useSocket>['socket']>(null);

  const onReconnect = useCallback(() => {
    cleanupAllPeers();
    const { roomId, myUserId, myDisplayName } = useRoomStore.getState();
    if (roomId && myUserId && myDisplayName && socketRef.current) {
      socketRef.current.emit('room:join', {
        roomId,
        userId: myUserId,
        displayName: myDisplayName,
      });
    }
  }, [cleanupAllPeers]);

  const socketReturn = useSocket({
    displayName,
    onReconnect,
  });

  // Keep socketRef in sync
  socketRef.current = socketReturn.socket;

  const { startScreenShare, stopScreenShare } = useScreenShare({
    peerRefs,
    localStreamRef,
    socket: socketReturn.socket,
  });

  useSignaling({
    socket: socketReturn.socket,
    peerRefs,
    createPeerConnection,
    addLocalTracksToPC,
    cleanupPeer,
    localStreamRef,
    iceServersRef,
  });

  // Setup WebRTC socket handlers (offer/answer/ice) and negotiation on each PC
  useEffect(() => {
    if (!socketReturn.socket) return;

    const socket = socketReturn.socket;
    const cleanup = setupPCSocketHandlers(socket);

    return () => {
      cleanup();
    };
  }, [socketReturn.socket, setupPCSocketHandlers]);

  // Emit pending join once socket connects
  useEffect(() => {
    if (socketReturn.socket?.connected && pendingJoinRef.current) {
      const joinData = pendingJoinRef.current;
      pendingJoinRef.current = null;
      socketReturn.socket.emit('room:join', joinData);
    }
  }, [socketReturn.socket, socketReturn.isConnected]);

  const joinRoom = useCallback(
    (roomId: string, name: string) => {
      const userId = crypto.randomUUID();
      setDisplayName(name);
      useRoomStore.getState().setConnectionStatus('connecting');

      pendingJoinRef.current = { roomId, userId, displayName: name };

      // If socket already exists and connected, emit immediately
      if (socketReturn.socket?.connected) {
        pendingJoinRef.current = null;
        socketReturn.socket.emit('room:join', { roomId, userId, displayName: name });
      }
    },
    [socketReturn.socket],
  );

  const leaveRoom = useCallback(() => {
    const { roomId } = useRoomStore.getState();
    if (roomId && socketReturn.socket) {
      socketReturn.socket.emit('room:leave', { roomId });
    }
    cleanupAllPeers();
    stopMedia();
    useRoomStore.getState().reset();
    useMediaStore.getState().reset();
    useChatStore.getState().reset();
    setDisplayName('');
  }, [socketReturn.socket, cleanupAllPeers, stopMedia]);

  const sendMessage = useCallback(
    (content: string) => {
      const trimmed = content.trim();
      if (!trimmed) return;
      if (trimmed.length > MESSAGE_MAX_LENGTH) return;

      const now = Date.now();
      if (now - lastChatTimeRef.current < CHAT_RATE_LIMIT_MS) return;
      lastChatTimeRef.current = now;

      const roomId = useRoomStore.getState().roomId;
      if (roomId && socketReturn.socket) {
        socketReturn.socket.emit('chat:message', {
          roomId,
          content: trimmed,
          timestamp: now,
        });
      }
    },
    [socketReturn.socket],
  );

  const handleToggleMute = useCallback(() => {
    toggleAudio();
    const roomId = useRoomStore.getState().roomId;
    const isAudioEnabled = !useMediaStore.getState().isAudioEnabled;
    if (roomId && socketReturn.socket) {
      socketReturn.socket.emit('media:toggle', { roomId, kind: 'audio', enabled: isAudioEnabled });
    }
  }, [toggleAudio, socketReturn.socket]);

  const handleToggleVideo = useCallback(() => {
    toggleVideo();
    const roomId = useRoomStore.getState().roomId;
    const isVideoEnabled = !useMediaStore.getState().isVideoEnabled;
    if (roomId && socketReturn.socket) {
      socketReturn.socket.emit('media:toggle', { roomId, kind: 'video', enabled: isVideoEnabled });
    }
  }, [toggleVideo, socketReturn.socket]);

  return {
    connectionStatus,
    joinRoom,
    leaveRoom,
    toggleMute: handleToggleMute,
    toggleVideo: handleToggleVideo,
    startScreenShare,
    stopScreenShare,
    sendMessage,
    startMedia,
    switchAudioDevice,
    switchVideoDevice,
  };
}
