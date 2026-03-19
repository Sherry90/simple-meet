import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import HomePage from '@/app/page';

vi.mock('next/navigation', () => ({
  useRouter: () => ({ push: vi.fn() }),
}));

describe('HomePage', () => {
  it('제목을 렌더링한다', () => {
    render(<HomePage />);
    expect(screen.getByRole('heading', { level: 1 })).toHaveTextContent(
      'Simple Meet',
    );
  });

  it('안내 문구를 표시한다', () => {
    render(<HomePage />);
    expect(screen.getByText(/WebRTC 화상회의/)).toBeInTheDocument();
  });
});
