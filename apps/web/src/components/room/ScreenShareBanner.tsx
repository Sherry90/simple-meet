'use client';

import { Monitor } from 'lucide-react';
import { useMediaStore } from '@/stores/mediaStore';

interface ScreenShareBannerProps {
  onStop?: () => void;
}

export function ScreenShareBanner({ onStop }: ScreenShareBannerProps) {
  const isScreenSharing = useMediaStore((s) => s.isScreenSharing);

  if (!isScreenSharing) return null;

  return (
    <div className="absolute top-4 left-1/2 -translate-x-1/2 z-10 bg-accent-blue/90 text-white rounded-lg px-4 py-2 flex items-center gap-2 shadow-md">
      <Monitor size={16} />
      <span className="text-sm font-medium">화면을 공유하고 있습니다</span>
      {onStop && (
        <button
          onClick={onStop}
          className="ml-2 bg-white/20 hover:bg-white/30 rounded px-2 py-0.5 text-xs"
        >
          공유 중지
        </button>
      )}
    </div>
  );
}
