'use client';

type ConnectionQuality = 'good' | 'warning' | 'bad' | 'connecting';

function getConnectionQuality(state: RTCPeerConnectionState): ConnectionQuality {
  switch (state) {
    case 'connected':
      return 'good';
    case 'new':
    case 'connecting':
      return 'connecting';
    case 'disconnected':
      return 'warning';
    case 'failed':
    case 'closed':
      return 'bad';
  }
}

const qualityStyles: Record<ConnectionQuality, string> = {
  good: 'bg-conn-good',
  warning: 'bg-conn-warning',
  bad: 'bg-conn-bad',
  connecting: 'bg-conn-connecting animate-pulse',
};

const qualityLabels: Record<ConnectionQuality, string> = {
  good: '양호',
  warning: '불안정',
  bad: '연결 끊김',
  connecting: '연결 중',
};

interface ConnectionIndicatorProps {
  connectionState: RTCPeerConnectionState;
}

export function ConnectionIndicator({ connectionState }: ConnectionIndicatorProps) {
  const quality = getConnectionQuality(connectionState);

  return (
    <div
      role="status"
      aria-label={`연결 상태: ${qualityLabels[quality]}`}
      className={`w-2 h-2 rounded-full ${qualityStyles[quality]}`}
    />
  );
}
