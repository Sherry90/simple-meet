import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { PermissionsDenied } from '@/components/error/PermissionsDenied';

describe('PermissionsDenied', () => {
  it('권한 거부 메시지 표시', () => {
    render(<PermissionsDenied onRetry={() => {}} />);
    expect(screen.getByText('카메라/마이크 권한이 필요합니다')).toBeInTheDocument();
  });

  it('[다시 시도] 클릭 → onRetry 콜백 호출', async () => {
    const user = userEvent.setup();
    const onRetry = vi.fn();
    render(<PermissionsDenied onRetry={onRetry} />);
    await user.click(screen.getByText('다시 시도'));
    expect(onRetry).toHaveBeenCalledOnce();
  });
});
