'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import {
  Mic, MicOff, Video, VideoOff, Monitor, MessageSquare, Users, PhoneOff,
} from 'lucide-react';
import { useMediaStore } from '@/stores/mediaStore';
import { useChatStore } from '@/stores/chatStore';
import { useRoomStore } from '@/stores/roomStore';
import { IconButton } from '@/components/ui/IconButton';
import { ParticipantList } from './ParticipantList';
import { browserFeatures } from '@/lib/browser';

interface ControlBarProps {
  onToggleMute: () => void;
  onToggleVideo: () => void;
  onStartScreenShare: () => Promise<void>;
  onStopScreenShare: () => void;
  onLeave: () => void;
  onSendMessage: (content: string) => void;
  className?: string;
}

export function ControlBar({
  onToggleMute,
  onToggleVideo,
  onStartScreenShare,
  onStopScreenShare,
  onLeave,
  className = '',
}: ControlBarProps) {
  const router = useRouter();
  const isAudioEnabled = useMediaStore((s) => s.isAudioEnabled);
  const isVideoEnabled = useMediaStore((s) => s.isVideoEnabled);
  const isScreenSharing = useMediaStore((s) => s.isScreenSharing);
  const isPanelOpen = useChatStore((s) => s.isPanelOpen);
  const unreadCount = useChatStore((s) => s.unreadCount);
  const peerCount = useRoomStore((s) => Object.keys(s.peers).length);
  const [isParticipantListOpen, setIsParticipantListOpen] = useState(false);

  const handleLeave = () => {
    onLeave();
    router.push('/');
  };

  const handleScreenShare = () => {
    if (isScreenSharing) {
      onStopScreenShare();
    } else {
      onStartScreenShare();
    }
  };

  return (
    <>
      <div
        role="toolbar"
        aria-label="회의 컨트롤"
        className={`
          fixed bottom-0 inset-x-0 bg-surface-secondary p-2 flex justify-around
          lg:absolute lg:bottom-6 lg:left-1/2 lg:-translate-x-1/2 lg:inset-x-auto
          lg:bg-surface-secondary/80 lg:backdrop-blur lg:rounded-lg lg:p-2 lg:gap-2
          pb-[max(0.5rem,env(safe-area-inset-bottom))]
          ${className}
        `}
      >
        <IconButton
          icon={isAudioEnabled ? Mic : MicOff}
          label={isAudioEnabled ? '음소거' : '음소거 해제'}
          variant={isAudioEnabled ? 'default' : 'danger'}
          onClick={onToggleMute}
        />
        <IconButton
          icon={isVideoEnabled ? Video : VideoOff}
          label={isVideoEnabled ? '카메라 끄기' : '카메라 켜기'}
          variant={isVideoEnabled ? 'default' : 'danger'}
          onClick={onToggleVideo}
        />
        {browserFeatures.supportsScreenShare && (
          <IconButton
            icon={Monitor}
            label={isScreenSharing ? '화면 공유 중지' : '화면 공유 시작'}
            variant={isScreenSharing ? 'active' : 'default'}
            onClick={handleScreenShare}
          />
        )}
        <IconButton
          icon={MessageSquare}
          label={isPanelOpen ? '채팅 닫기' : '채팅 열기'}
          variant={isPanelOpen ? 'active' : 'default'}
          badge={!isPanelOpen ? unreadCount : undefined}
          onClick={() => useChatStore.getState().togglePanel()}
        />
        <div className="relative">
          <IconButton
            icon={Users}
            label="참가자 목록"
            badge={peerCount + 1}
            onClick={() => setIsParticipantListOpen(!isParticipantListOpen)}
          />
          <ParticipantList
            isOpen={isParticipantListOpen}
            onClose={() => setIsParticipantListOpen(false)}
          />
        </div>
        <IconButton
          icon={PhoneOff}
          label="회의 나가기"
          variant="danger"
          onClick={handleLeave}
        />
      </div>
    </>
  );
}
