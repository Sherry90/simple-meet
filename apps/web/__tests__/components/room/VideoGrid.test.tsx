import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { VideoGrid } from '@/components/room/VideoGrid';
import { useRoomStore, initialRoomState, type PeerInfo } from '@/stores/roomStore';
import { useMediaStore, initialMediaState } from '@/stores/mediaStore';

vi.mock('@/lib/streamRegistry', () => ({
  streamRegistry: { get: () => undefined, set: () => {}, delete: () => {} },
}));

function makePeer(userId: string, overrides: Partial<PeerInfo> = {}): PeerInfo {
  return {
    userId,
    displayName: `User-${userId}`,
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

describe('VideoGrid', () => {
  beforeEach(() => {
    useRoomStore.setState({ ...initialRoomState, myDisplayName: '나' });
    useMediaStore.setState(initialMediaState);
  });

  it('1명 → grid-cols-1', () => {
    const { container } = render(<VideoGrid />);
    // Only local video, no peers → totalCount = 1
    const grid = container.firstElementChild;
    expect(grid?.className).toContain('grid-cols-1');
  });

  it('2명 → grid-cols-2', () => {
    useRoomStore.setState({
      peers: { 'u-1': makePeer('u-1') },
    });
    const { container } = render(<VideoGrid />);
    const grid = container.firstElementChild;
    expect(grid?.className).toContain('grid-cols-2');
  });

  it('4명 → grid-cols-2 grid-rows-2', () => {
    useRoomStore.setState({
      peers: {
        'u-1': makePeer('u-1'),
        'u-2': makePeer('u-2'),
        'u-3': makePeer('u-3'),
      },
    });
    const { container } = render(<VideoGrid />);
    const grid = container.firstElementChild;
    expect(grid?.className).toContain('grid-cols-2');
    expect(grid?.className).toContain('grid-rows-2');
  });

  it('6명 → grid-cols-3 grid-rows-2', () => {
    useRoomStore.setState({
      peers: {
        'u-1': makePeer('u-1'),
        'u-2': makePeer('u-2'),
        'u-3': makePeer('u-3'),
        'u-4': makePeer('u-4'),
        'u-5': makePeer('u-5'),
      },
    });
    const { container } = render(<VideoGrid />);
    const grid = container.firstElementChild;
    expect(grid?.className).toContain('grid-cols-3');
    expect(grid?.className).toContain('grid-rows-2');
  });
});
