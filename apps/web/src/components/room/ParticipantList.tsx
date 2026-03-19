'use client';

import { useEffect, useRef } from 'react';
import { Mic, MicOff, Video, VideoOff } from 'lucide-react';
import { useRoomStore } from '@/stores/roomStore';
import { Avatar } from '@/components/ui/Avatar';
import { ConnectionIndicator } from '@/components/ui/ConnectionIndicator';

interface ParticipantListProps {
  isOpen: boolean;
  onClose: () => void;
}

export function ParticipantList({ isOpen, onClose }: ParticipantListProps) {
  const peers = useRoomStore((s) => s.peers);
  const myUserId = useRoomStore((s) => s.myUserId);
  const myDisplayName = useRoomStore((s) => s.myDisplayName);
  const isAudioEnabled = useRoomStore((s) => true); // Local audio handled by mediaStore
  const isVideoEnabled = useRoomStore((s) => true);
  const ref = useRef<HTMLDivElement>(null);

  useEffect(() => {
    if (!isOpen) return;
    const handleEscape = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    const handleClickOutside = (e: MouseEvent) => {
      if (ref.current && !ref.current.contains(e.target as Node)) {
        onClose();
      }
    };
    document.addEventListener('keydown', handleEscape);
    document.addEventListener('mousedown', handleClickOutside);
    return () => {
      document.removeEventListener('keydown', handleEscape);
      document.removeEventListener('mousedown', handleClickOutside);
    };
  }, [isOpen, onClose]);

  if (!isOpen) return null;

  const peerList = Object.values(peers);

  return (
    <div
      ref={ref}
      className="absolute bottom-full mb-2 right-0 w-72 bg-surface-secondary border border-border-default rounded-lg shadow-md overflow-hidden max-sm:fixed max-sm:inset-0 max-sm:w-auto max-sm:m-0 max-sm:rounded-none max-sm:z-40"
      role="list"
      aria-label="참가자 목록"
    >
      <div className="px-4 py-3 border-b border-border-default font-semibold text-sm">
        참가자 ({peerList.length + 1})
      </div>
      <div className="max-h-64 overflow-y-auto max-sm:max-h-none">
        {/* Me */}
        <div className="flex items-center gap-3 px-4 py-2" role="listitem">
          <Avatar displayName={myDisplayName ?? '나'} size="sm" />
          <span className="flex-1 text-sm truncate">{myDisplayName} (나)</span>
        </div>

        {/* Peers */}
        {peerList.map((peer) => (
          <div key={peer.userId} className="flex items-center gap-3 px-4 py-2" role="listitem">
            <Avatar displayName={peer.displayName} size="sm" />
            <span className="flex-1 text-sm truncate">{peer.displayName}</span>
            <div className="flex items-center gap-2">
              {peer.isAudioEnabled ? (
                <Mic size={14} className="text-text-secondary" />
              ) : (
                <MicOff size={14} className="text-text-tertiary" />
              )}
              {peer.isVideoEnabled ? (
                <Video size={14} className="text-text-secondary" />
              ) : (
                <VideoOff size={14} className="text-text-tertiary" />
              )}
              <ConnectionIndicator connectionState={peer.connectionState} />
            </div>
          </div>
        ))}
      </div>
    </div>
  );
}
