'use client';

import { useEffect, useRef } from 'react';
import type { MeetSocket } from '@/lib/socket';
import type { PeerConnectionRef } from '@/types/peerConnection';
import { MeetErrorCode } from '@meet/shared';
import { useRoomStore } from '@/stores/roomStore';
import { useChatStore } from '@/stores/chatStore';
import { useToastStore } from '@/stores/toastStore';
import { streamRegistry } from '@/lib/streamRegistry';

interface UseSignalingOptions {
  socket: MeetSocket | null;
  peerRefs: React.MutableRefObject<Map<string, PeerConnectionRef>>;
  createPeerConnection: (
    userId: string,
    opts: { isPolite: boolean; iceServers: RTCIceServer[] },
  ) => PeerConnectionRef;
  addLocalTracksToPC: (pc: RTCPeerConnection, localStream: MediaStream | null) => void;
  cleanupPeer: (userId: string) => void;
  localStreamRef: React.MutableRefObject<MediaStream | null>;
  iceServersRef: React.MutableRefObject<RTCIceServer[]>;
}

export function useSignaling({
  socket,
  peerRefs,
  createPeerConnection,
  addLocalTracksToPC,
  cleanupPeer,
  localStreamRef,
  iceServersRef,
}: UseSignalingOptions) {
  const stableRefs = useRef({ createPeerConnection, addLocalTracksToPC, cleanupPeer });
  stableRefs.current = { createPeerConnection, addLocalTracksToPC, cleanupPeer };

  useEffect(() => {
    if (!socket) return;

    const handleRoomJoined = (data: {
      roomId: string;
      participants: Array<{
        userId: string;
        displayName: string;
        isAudioEnabled: boolean;
        isVideoEnabled: boolean;
        isPolite: boolean;
      }>;
      you: { userId: string; displayName: string; isPolite: boolean };
      iceServers: RTCIceServer[];
    }) => {
      const { setRoom, setConnectionStatus, addPeer } = useRoomStore.getState();
      setRoom(data.roomId, data.you.userId, data.you.displayName);
      setConnectionStatus('connected');

      iceServersRef.current = data.iceServers;

      for (const peer of data.participants) {
        addPeer({
          userId: peer.userId,
          displayName: peer.displayName,
          connectionState: 'new',
          iceConnectionState: 'new',
          isAudioEnabled: peer.isAudioEnabled,
          isVideoEnabled: peer.isVideoEnabled,
          isScreenSharing: false,
          streamId: null,
          isPolite: true,
        });
        const ref = stableRefs.current.createPeerConnection(peer.userId, {
          isPolite: true,
          iceServers: data.iceServers,
        });
        stableRefs.current.addLocalTracksToPC(ref.pc, localStreamRef.current);
      }
    };

    const handlePeerJoined = (data: {
      participant: {
        userId: string;
        displayName: string;
        isAudioEnabled: boolean;
        isVideoEnabled: boolean;
        isPolite: boolean;
      };
    }) => {
      const { participant } = data;
      useRoomStore.getState().addPeer({
        userId: participant.userId,
        displayName: participant.displayName,
        connectionState: 'new',
        iceConnectionState: 'new',
        isAudioEnabled: participant.isAudioEnabled,
        isVideoEnabled: participant.isVideoEnabled,
        isScreenSharing: false,
        streamId: null,
        isPolite: false,
      });

      const ref = stableRefs.current.createPeerConnection(participant.userId, {
        isPolite: false,
        iceServers: iceServersRef.current,
      });
      stableRefs.current.addLocalTracksToPC(ref.pc, localStreamRef.current);

      useToastStore.getState().addToast('info', `${participant.displayName}님이 입장했습니다`);
    };

    const handlePeerLeft = (data: { userId: string }) => {
      const peer = useRoomStore.getState().peers[data.userId];
      const displayName = peer?.displayName ?? data.userId;

      stableRefs.current.cleanupPeer(data.userId);
      if (peer?.streamId) {
        streamRegistry.delete(peer.streamId);
      }
      useRoomStore.getState().removePeer(data.userId);
      useToastStore.getState().addToast('info', `${displayName}님이 퇴장했습니다`);
    };

    const handleMediaToggled = (data: {
      userId: string;
      kind: 'audio' | 'video' | 'screenShare';
      enabled: boolean;
    }) => {
      useRoomStore.getState().togglePeerMedia(data.userId, data.kind, data.enabled);

      if (data.kind === 'screenShare') {
        const peer = useRoomStore.getState().peers[data.userId];
        const displayName = peer?.displayName ?? data.userId;
        useToastStore.getState().addToast(
          'info',
          data.enabled
            ? `${displayName}님이 화면을 공유합니다`
            : `${displayName}님이 화면 공유를 종료했습니다`,
        );
      }
    };

    const handleChatMessage = (data: {
      userId: string;
      displayName: string;
      content: string;
      timestamp: number;
    }) => {
      const isMine = data.userId === useRoomStore.getState().myUserId;
      useChatStore.getState().addMessage({
        userId: data.userId,
        displayName: data.displayName,
        content: data.content,
        timestamp: data.timestamp,
        isMine,
      });

      if (!isMine && !useChatStore.getState().isPanelOpen) {
        const preview = data.content.length > 30 ? data.content.slice(0, 30) + '...' : data.content;
        useToastStore.getState().addToast('info', `${data.displayName}: ${preview}`);
      }
    };

    const handleError = (data: { code: string; message: string }) => {
      const errorCode = Object.values(MeetErrorCode).includes(data.code as MeetErrorCode)
        ? (data.code as MeetErrorCode)
        : MeetErrorCode.CONNECTION_FAILED;
      useRoomStore.getState().setConnectionStatus('error');
      useRoomStore.getState().setError(errorCode);
    };

    socket.on('room:joined', handleRoomJoined);
    socket.on('room:peer-joined', handlePeerJoined);
    socket.on('room:peer-left', handlePeerLeft);
    socket.on('media:peer-toggled', handleMediaToggled);
    socket.on('chat:message', handleChatMessage);
    socket.on('error', handleError);

    return () => {
      socket.off('room:joined', handleRoomJoined);
      socket.off('room:peer-joined', handlePeerJoined);
      socket.off('room:peer-left', handlePeerLeft);
      socket.off('media:peer-toggled', handleMediaToggled);
      socket.off('chat:message', handleChatMessage);
      socket.off('error', handleError);
    };
  }, [socket, peerRefs, localStreamRef, iceServersRef]);
}
