'use client';

import { useEffect, useRef } from 'react';
import { useMediaStore } from '@/stores/mediaStore';
import { streamRegistry } from '@/lib/streamRegistry';
import { Avatar } from '@/components/ui/Avatar';
import { useRoomStore } from '@/stores/roomStore';

interface LocalVideoProps {
  className?: string;
  isPresenter?: boolean;
}

export function LocalVideo({ className = '', isPresenter = false }: LocalVideoProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const localStreamId = useMediaStore((s) => s.localStreamId);
  const isVideoEnabled = useMediaStore((s) => s.isVideoEnabled);
  const myDisplayName = useRoomStore((s) => s.myDisplayName);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const stream = localStreamId ? streamRegistry.get(localStreamId) : null;
    video.srcObject = stream ?? null;
  }, [localStreamId]);

  const showVideo = localStreamId && isVideoEnabled;

  return (
    <div
      className={`relative bg-surface-secondary rounded-lg overflow-hidden h-full ${className}`}
    >
      <video
        ref={videoRef}
        autoPlay
        playsInline
        muted
        className={`w-full h-full object-cover ${!showVideo ? 'hidden' : ''}`}
        style={{ transform: isPresenter ? undefined : 'scaleX(-1)' }}
      />

      {!showVideo && (
        <div className="w-full h-full flex items-center justify-center">
          <Avatar displayName={myDisplayName ?? '나'} size="lg" />
        </div>
      )}

      <div className="absolute bottom-2 left-2">
        <span className="bg-black/60 text-white text-xs px-2 py-0.5 rounded">나</span>
      </div>
    </div>
  );
}
