import { describe, it, expect, vi, beforeEach } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ControlBar } from '@/components/room/ControlBar';
import { useMediaStore, initialMediaState } from '@/stores/mediaStore';
import { useChatStore, initialChatState } from '@/stores/chatStore';
import { useRoomStore, initialRoomState } from '@/stores/roomStore';

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

// Mock browser features
vi.mock('@/lib/browser', () => ({
  browserFeatures: { isIOS: false, supportsScreenShare: true },
}));

const defaultProps = {
  onToggleMute: vi.fn(),
  onToggleVideo: vi.fn(),
  onStartScreenShare: vi.fn().mockResolvedValue(undefined),
  onStopScreenShare: vi.fn(),
  onLeave: vi.fn(),
  onSendMessage: vi.fn(),
};

describe('ControlBar', () => {
  beforeEach(() => {
    useMediaStore.setState(initialMediaState);
    useChatStore.setState(initialChatState);
    useRoomStore.setState(initialRoomState);
    vi.clearAllMocks();
  });

  it('음소거 버튼 클릭 → toggleMute 호출', async () => {
    const user = userEvent.setup();
    render(<ControlBar {...defaultProps} />);
    await user.click(screen.getByLabelText('음소거'));
    expect(defaultProps.onToggleMute).toHaveBeenCalledOnce();
  });

  it('카메라 버튼 클릭 → toggleVideo 호출', async () => {
    const user = userEvent.setup();
    render(<ControlBar {...defaultProps} />);
    await user.click(screen.getByLabelText('카메라 끄기'));
    expect(defaultProps.onToggleVideo).toHaveBeenCalledOnce();
  });

  it('화면공유 버튼 클릭 → startScreenShare 호출', async () => {
    const user = userEvent.setup();
    render(<ControlBar {...defaultProps} />);
    await user.click(screen.getByLabelText('화면 공유 시작'));
    expect(defaultProps.onStartScreenShare).toHaveBeenCalledOnce();
  });

  it('퇴장 버튼 클릭 → leaveRoom + router.push("/")', async () => {
    const user = userEvent.setup();
    render(<ControlBar {...defaultProps} />);
    await user.click(screen.getByLabelText('회의 나가기'));
    expect(defaultProps.onLeave).toHaveBeenCalledOnce();
    expect(mockPush).toHaveBeenCalledWith('/');
  });

  it('채팅 unreadCount > 0일 때 badge 표시', () => {
    useChatStore.setState({ unreadCount: 5, isPanelOpen: false });
    render(<ControlBar {...defaultProps} />);
    expect(screen.getByText('5')).toBeInTheDocument();
  });
});
