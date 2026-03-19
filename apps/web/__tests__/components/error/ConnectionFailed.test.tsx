import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { ConnectionFailed } from '@/components/error/ConnectionFailed';

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

describe('ConnectionFailed', () => {
  it('연결 실패 메시지 표시', () => {
    render(<ConnectionFailed onRetry={() => {}} />);
    expect(screen.getByText('연결에 실패했습니다')).toBeInTheDocument();
  });

  it('[다시 시도] 클릭 → onRetry 콜백 호출', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(<ConnectionFailed onRetry={onRetry} />);
    await user.click(screen.getByText('다시 시도'));
    expect(onRetry).toHaveBeenCalledOnce();
  });

  it('[홈으로] 클릭 → router.push("/") 호출', async () => {
    const user = userEvent.setup();
    render(<ConnectionFailed onRetry={() => {}} />);
    await user.click(screen.getByText('홈으로'));
    expect(mockPush).toHaveBeenCalledWith('/');
  });
});
