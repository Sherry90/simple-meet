'use client';

import { useShallow } from 'zustand/react/shallow';
import { useRoomStore } from '@/stores/roomStore';
import { useMediaStore } from '@/stores/mediaStore';
import { VideoTile } from './VideoTile';
import { LocalVideo } from './LocalVideo';

function getGridClass(count: number): string {
  if (count <= 1) return 'grid-cols-1';
  if (count === 2) return 'grid-cols-2';
  if (count <= 4) return 'grid-cols-2 grid-rows-2';
  if (count <= 6) return 'grid-cols-3 grid-rows-2';
  return 'grid-cols-3 grid-rows-3';
}

interface VideoGridProps {
  className?: string;
}

export function VideoGrid({ className = '' }: VideoGridProps) {
  const peerIds = useRoomStore(useShallow((s) => Object.keys(s.peers)));
  const isAnyScreenSharing = useRoomStore((s) =>
    Object.values(s.peers).some((p) => p.isScreenSharing),
  );
  const myScreenSharing = useMediaStore((s) => s.isScreenSharing);

  const totalCount = peerIds.length + 1; // +1 for local
  const isPresenting = isAnyScreenSharing || myScreenSharing;

  if (isPresenting) {
    // Find the screen sharer's tile
    const screenSharerId = Object.entries(useRoomStore.getState().peers).find(
      ([_, p]) => p.isScreenSharing,
    )?.[0];

    return (
      <div className={`h-full flex flex-col gap-2 p-2 ${className}`} role="list" aria-label="참가자 비디오">
        <div className="flex-1 min-h-0" role="listitem">
          {screenSharerId ? (
            <VideoTile userId={screenSharerId} isPresenter />
          ) : (
            <LocalVideo isPresenter />
          )}
        </div>
        <div className="h-1/5 flex gap-2 overflow-x-auto">
          {!myScreenSharing && (
            <div className="shrink-0 aspect-video h-full" role="listitem">
              <LocalVideo />
            </div>
          )}
          {peerIds
            .filter((id) => id !== screenSharerId)
            .map((id) => (
              <div key={id} className="shrink-0 aspect-video h-full" role="listitem">
                <VideoTile userId={id} />
              </div>
            ))}
        </div>
      </div>
    );
  }

  return (
    <div
      className={`grid gap-2 h-full p-2 grid-cols-1 sm:grid-cols-2 lg:${getGridClass(totalCount)} ${className}`}
      role="list"
      aria-label="참가자 비디오"
    >
      <div role="listitem">
        <LocalVideo />
      </div>
      {peerIds.map((id) => (
        <div key={id} role="listitem">
          <VideoTile userId={id} />
        </div>
      ))}
    </div>
  );
}
