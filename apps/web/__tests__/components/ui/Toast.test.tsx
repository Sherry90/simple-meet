import { describe, it, expect, beforeEach, vi } from 'vitest';
import { render, screen, act } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ToastContainer } from '@/components/ui/Toast';
import { useToastStore } from '@/stores/toastStore';

describe('Toast', () => {
  beforeEach(() => {
    useToastStore.setState({ toasts: [] });
    vi.stubGlobal('crypto', {
      randomUUID: () => 'test-uuid-' + Math.random().toString(36).slice(2),
    });
  });

  it('toastStore.toasts 배열 렌더링', () => {
    useToastStore.getState().addToast('info', '테스트 메시지');
    render(<ToastContainer />);
    expect(screen.getByText('테스트 메시지')).toBeInTheDocument();
  });

  it('duration 후 자동 제거 (removeToast 호출)', async () => {
    vi.useFakeTimers();
    useToastStore.getState().addToast('info', '자동 제거', 1000);
    render(<ToastContainer />);
    expect(screen.getByText('자동 제거')).toBeInTheDocument();

    await act(async () => {
      vi.advanceTimersByTime(1100);
    });
    expect(screen.queryByText('자동 제거')).not.toBeInTheDocument();
    vi.useRealTimers();
  });

  it('닫기 버튼 클릭 → removeToast 호출', async () => {
    const user = userEvent.setup();
    useToastStore.getState().addToast('info', '수동 닫기');
    render(<ToastContainer />);
    const closeBtn = screen.getByLabelText('닫기');
    await user.click(closeBtn);
    expect(screen.queryByText('수동 닫기')).not.toBeInTheDocument();
  });
});
