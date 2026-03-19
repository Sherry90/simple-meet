'use client';

import { useState, useEffect, useCallback, useRef } from 'react';
import { MeetErrorCode } from '@meet/shared';
import { useRoomStore } from '@/stores/roomStore';
import { useWebRTC } from '@/hooks/useWebRTC';
import { JoinForm } from '@/components/join/JoinForm';
import { VideoGrid } from './VideoGrid';
import { ControlBar } from './ControlBar';
import { ChatPanel } from './ChatPanel';
import { ScreenShareBanner } from './ScreenShareBanner';
import { PermissionsDenied } from '@/components/error/PermissionsDenied';
import { RoomFull } from '@/components/error/RoomFull';
import { ConnectionFailed } from '@/components/error/ConnectionFailed';
import { Spinner } from '@/components/ui/Spinner';

type RoomPageState =
  | { phase: 'preview' }
  | { phase: 'joining' }
  | { phase: 'connected' }
  | { phase: 'error'; code: MeetErrorCode };

const JOIN_TIMEOUT_MS = 10_000;

interface RoomPageProps {
  roomId: string;
}

export function RoomPage({ roomId }: RoomPageProps) {
  const [pageState, setPageState] = useState<RoomPageState>({ phase: 'preview' });
  const timeoutRef = useRef<ReturnType<typeof setTimeout>>(undefined);
  const leaveRoomRef = useRef<() => void>(() => {});
  const webrtc = useWebRTC();
  leaveRoomRef.current = webrtc.leaveRoom;
  const connectionStatus = useRoomStore((s) => s.connectionStatus);
  const error = useRoomStore((s) => s.error);

  // Monitor error state
  useEffect(() => {
    if (error) {
      setPageState({ phase: 'error', code: error });
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    }
  }, [error]);

  // Monitor connection success
  useEffect(() => {
    if (connectionStatus === 'connected' && pageState.phase === 'joining') {
      setPageState({ phase: 'connected' });
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    }
  }, [connectionStatus, pageState.phase]);

  // Cleanup on unmount
  useEffect(() => {
    return () => {
      leaveRoomRef.current();
      if (timeoutRef.current) clearTimeout(timeoutRef.current);
    };
  }, []);

  const handleJoin = useCallback(
    (displayName: string) => {
      setPageState({ phase: 'joining' });
      webrtc.joinRoom(roomId, displayName);

      timeoutRef.current = setTimeout(() => {
        if (useRoomStore.getState().connectionStatus !== 'connected') {
          useRoomStore.getState().setConnectionStatus('error');
          useRoomStore.getState().setError(MeetErrorCode.CONNECTION_FAILED);
        }
      }, JOIN_TIMEOUT_MS);
    },
    [roomId, webrtc],
  );

  const handleRetry = useCallback(() => {
    webrtc.leaveRoom();
    useRoomStore.getState().setError(null);
    setPageState({ phase: 'preview' });
  }, [webrtc]);

  if (pageState.phase === 'preview') {
    return (
      <JoinForm
        roomId={roomId}
        onJoin={handleJoin}
        startMedia={webrtc.startMedia}
        switchAudioDevice={webrtc.switchAudioDevice}
        switchVideoDevice={webrtc.switchVideoDevice}
      />
    );
  }

  if (pageState.phase === 'joining') {
    return (
      <main className="min-h-dvh flex flex-col items-center justify-center gap-4">
        <Spinner size="lg" />
        <p className="text-text-secondary">연결 중...</p>
      </main>
    );
  }

  if (pageState.phase === 'error') {
    switch (pageState.code) {
      case MeetErrorCode.PERMISSION_DENIED:
        return <PermissionsDenied onRetry={handleRetry} />;
      case MeetErrorCode.ROOM_FULL:
        return <RoomFull maxParticipants={8} />;
      default:
        return <ConnectionFailed onRetry={handleRetry} />;
    }
  }

  // connected
  return (
    <main className="h-dvh flex flex-col bg-surface-primary relative">
      <div className="flex-1 flex overflow-hidden">
        <div className="flex-1 relative">
          <VideoGrid />
          <ScreenShareBanner />
          <ControlBar
            onToggleMute={webrtc.toggleMute}
            onToggleVideo={webrtc.toggleVideo}
            onStartScreenShare={webrtc.startScreenShare}
            onStopScreenShare={webrtc.stopScreenShare}
            onLeave={webrtc.leaveRoom}
            onSendMessage={webrtc.sendMessage}
          />
        </div>
        <ChatPanel onSendMessage={webrtc.sendMessage} />
      </div>
    </main>
  );
}
