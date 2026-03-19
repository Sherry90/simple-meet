'use client';

import { useCallback } from 'react';
import type { PeerConnectionRef } from '@/types/peerConnection';
import type { MeetSocket } from '@/lib/socket';
import { useMediaStore } from '@/stores/mediaStore';
import { useRoomStore } from '@/stores/roomStore';
import { useToastStore } from '@/stores/toastStore';
import { streamRegistry } from '@/lib/streamRegistry';

interface UseScreenShareOptions {
  peerRefs: React.MutableRefObject<Map<string, PeerConnectionRef>>;
  localStreamRef: React.MutableRefObject<MediaStream | null>;
  socket: MeetSocket | null;
}

interface UseScreenShareReturn {
  startScreenShare(): Promise<void>;
  stopScreenShare(): void;
}

export function useScreenShare({
  peerRefs,
  localStreamRef,
  socket,
}: UseScreenShareOptions): UseScreenShareReturn {
  const startScreenShare = useCallback(async () => {
    try {
      const screenStream = await navigator.mediaDevices.getDisplayMedia({ video: true });
      const screenTrack = screenStream.getVideoTracks()[0];

      for (const ref of peerRefs.current.values()) {
        const sender = ref.pc.getSenders().find((s) => s.track?.kind === 'video');
        if (sender) {
          await sender.replaceTrack(screenTrack);
        }
      }

      streamRegistry.set(screenStream.id, screenStream);
      useMediaStore.getState().setScreenSharing(true, screenStream.id);

      const roomId = useRoomStore.getState().roomId;
      if (roomId && socket) {
        socket.emit('media:toggle', { roomId, kind: 'screenShare', enabled: true });
      }

      screenTrack.onended = () => {
        stopScreenShare();
      };
    } catch (err) {
      if (err instanceof DOMException && err.name === 'NotAllowedError') {
        return;
      }
      console.error('[useScreenShare] getDisplayMedia failed:', err);
      useToastStore.getState().addToast('error', '화면 공유를 시작할 수 없습니다.');
    }
  }, [peerRefs, socket]);

  const stopScreenShare = useCallback(() => {
    const { screenStreamId } = useMediaStore.getState();
    if (screenStreamId) {
      const screenStream = streamRegistry.get(screenStreamId);
      screenStream?.getTracks().forEach((t) => t.stop());
      streamRegistry.delete(screenStreamId);
    }

    const cameraTrack = localStreamRef.current?.getVideoTracks()[0] ?? null;
    for (const ref of peerRefs.current.values()) {
      const sender = ref.pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender && cameraTrack) {
        sender.replaceTrack(cameraTrack);
      }
    }

    useMediaStore.getState().setScreenSharing(false);

    const roomId = useRoomStore.getState().roomId;
    if (roomId && socket) {
      socket.emit('media:toggle', { roomId, kind: 'screenShare', enabled: false });
    }
  }, [peerRefs, localStreamRef, socket]);

  return { startScreenShare, stopScreenShare };
}
