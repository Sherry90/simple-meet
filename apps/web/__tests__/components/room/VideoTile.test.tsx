import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { VideoTile } from '@/components/room/VideoTile';
import { useRoomStore, initialRoomState, type PeerInfo } from '@/stores/roomStore';

const mockStream = {} as MediaStream;
vi.mock('@/lib/streamRegistry', () => ({
  streamRegistry: {
    get: (id: string) => (id === 'stream-1' ? mockStream : undefined),
    set: () => {},
    delete: () => {},
  },
}));

function makePeer(overrides: Partial<PeerInfo> = {}): PeerInfo {
  return {
    userId: 'user-1',
    displayName: 'Alice',
    connectionState: 'connected',
    iceConnectionState: 'connected',
    isAudioEnabled: true,
    isVideoEnabled: true,
    isScreenSharing: false,
    streamId: null,
    isPolite: false,
    ...overrides,
  };
}

describe('VideoTile', () => {
  beforeEach(() => {
    useRoomStore.setState(initialRoomState);
  });

  it('streamId 존재 시: video 요소가 숨겨지지 않음', () => {
    useRoomStore.setState({
      peers: { 'user-1': makePeer({ streamId: 'stream-1' }) },
    });
    const { container } = render(<VideoTile userId="user-1" />);
    const video = container.querySelector('video');
    expect(video).not.toHaveClass('hidden');
  });

  it('<video> 요소에 playsInline 속성 존재', () => {
    useRoomStore.setState({
      peers: { 'user-1': makePeer({ streamId: 'stream-1' }) },
    });
    const { container } = render(<VideoTile userId="user-1" />);
    const video = container.querySelector('video');
    // playsInline is a boolean attribute
    expect(video).toHaveAttribute('playsinline', '');
  });

  it('<video> 요소에 autoPlay 속성 존재', () => {
    useRoomStore.setState({
      peers: { 'user-1': makePeer({ streamId: 'stream-1' }) },
    });
    const { container } = render(<VideoTile userId="user-1" />);
    const video = container.querySelector('video');
    expect(video).toHaveAttribute('autoplay', '');
  });

  it('streamId null일 때: Avatar 컴포넌트 렌더', () => {
    useRoomStore.setState({
      peers: { 'user-1': makePeer({ streamId: null }) },
    });
    render(<VideoTile userId="user-1" />);
    expect(screen.getByText('A')).toBeInTheDocument(); // Avatar initial
  });

  it('isAudioEnabled=false일 때: muted 뱃지 표시', () => {
    useRoomStore.setState({
      peers: { 'user-1': makePeer({ isAudioEnabled: false }) },
    });
    const { container } = render(<VideoTile userId="user-1" />);
    // MicOff icon wrapper has bg-accent-red
    expect(container.querySelector('.bg-accent-red\\/80')).toBeInTheDocument();
  });

  it('connectionState에 따라 ConnectionIndicator 색상 변경', () => {
    useRoomStore.setState({
      peers: { 'user-1': makePeer({ connectionState: 'failed' }) },
    });
    const { container } = render(<VideoTile userId="user-1" />);
    expect(container.querySelector('.bg-conn-bad')).toBeInTheDocument();
  });

  it('displayName 라벨 표시', () => {
    useRoomStore.setState({
      peers: { 'user-1': makePeer({ displayName: 'Alice' }) },
    });
    render(<VideoTile userId="user-1" />);
    expect(screen.getByText('Alice')).toBeInTheDocument();
  });

  it('isScreenSharing=true일 때 Screen 라벨 표시', () => {
    useRoomStore.setState({
      peers: {
        'user-1': makePeer({ displayName: 'Alice', isScreenSharing: true }),
      },
    });
    render(<VideoTile userId="user-1" />);
    expect(screen.getByText('Screen - Alice')).toBeInTheDocument();
  });
});
