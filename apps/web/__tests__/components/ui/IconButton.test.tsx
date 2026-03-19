import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Mic } from 'lucide-react';
import { IconButton } from '@/components/ui/IconButton';

describe('IconButton', () => {
  it('icon prop으로 전달된 아이콘 렌더', () => {
    render(<IconButton icon={Mic} label="마이크" />);
    expect(screen.getByRole('button').querySelector('svg')).toBeInTheDocument();
  });

  it('label → aria-label 속성 설정', () => {
    render(<IconButton icon={Mic} label="음소거" />);
    expect(screen.getByRole('button')).toHaveAttribute('aria-label', '음소거');
  });

  it('badge > 0일 때 badge 표시', () => {
    render(<IconButton icon={Mic} label="test" badge={3} />);
    expect(screen.getByText('3')).toBeInTheDocument();
  });

  it('badge === 0 또는 undefined일 때 badge 숨김', () => {
    const { container, rerender } = render(
      <IconButton icon={Mic} label="test" badge={0} />,
    );
    expect(container.querySelector('.bg-accent-red')).not.toBeInTheDocument();

    rerender(<IconButton icon={Mic} label="test" />);
    expect(container.querySelector('.bg-accent-red')).not.toBeInTheDocument();
  });
});
