'use client';

import { useEffect, useRef } from 'react';
import { MicOff } from 'lucide-react';
import { useRoomStore } from '@/stores/roomStore';
import { streamRegistry } from '@/lib/streamRegistry';
import { Avatar } from '@/components/ui/Avatar';
import { ConnectionIndicator } from '@/components/ui/ConnectionIndicator';
import { Spinner } from '@/components/ui/Spinner';

interface VideoTileProps {
  userId: string;
  isPresenter?: boolean;
}

export function VideoTile({ userId, isPresenter = false }: VideoTileProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const peer = useRoomStore((s) => s.peers[userId]);

  const streamId = peer?.streamId;

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const stream = streamId ? streamRegistry.get(streamId) : null;
    video.srcObject = stream ?? null;
  }, [streamId]);

  if (!peer) return null;

  const { displayName, connectionState, isAudioEnabled, isVideoEnabled, isScreenSharing } = peer;
  const isConnecting = connectionState === 'new' || connectionState === 'connecting';
  const showVideo = streamId && isVideoEnabled;

  return (
    <div
      className={`relative bg-surface-secondary rounded-lg overflow-hidden ${isPresenter ? 'h-full' : 'h-full'}`}
      data-testid="remote-video"
      aria-label={`${displayName}의 비디오`}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        className={`w-full h-full object-cover ${!showVideo ? 'hidden' : ''}`}
      />

      {!showVideo && (
        <div className="w-full h-full flex flex-col items-center justify-center gap-2">
          {isConnecting ? (
            <>
              <Spinner size="lg" />
              <span className="text-text-secondary text-sm">연결 중...</span>
            </>
          ) : (
            <Avatar displayName={displayName} size="lg" />
          )}
        </div>
      )}

      {/* Overlays */}
      <div className="absolute top-2 right-2">
        <ConnectionIndicator connectionState={connectionState} />
      </div>

      {!isAudioEnabled && (
        <div className="absolute bottom-2 right-2 bg-accent-red/80 rounded-full p-1">
          <MicOff size={14} className="text-white" />
        </div>
      )}

      <div className="absolute bottom-2 left-2">
        <span className="bg-black/60 text-white text-xs px-2 py-0.5 rounded">
          {isScreenSharing ? `Screen - ${displayName}` : displayName}
        </span>
      </div>
    </div>
  );
}
