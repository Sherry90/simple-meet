import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { RoomFull } from '@/components/error/RoomFull';

const mockPush = vi.fn();
vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: mockPush }),
}));

describe('RoomFull', () => {
  it('최대 인원 메시지 표시', () => {
    render(<RoomFull maxParticipants={8} />);
    expect(screen.getByText('방이 가득 찼습니다')).toBeInTheDocument();
    expect(screen.getByText(/최대 8명/)).toBeInTheDocument();
  });

  it('[홈으로 돌아가기] 클릭 → router.push("/") 호출', async () => {
    const user = userEvent.setup();
    render(<RoomFull maxParticipants={8} />);
    await user.click(screen.getByText('홈으로 돌아가기'));
    expect(mockPush).toHaveBeenCalledWith('/');
  });
});
