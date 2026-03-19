import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { Avatar } from '@/components/ui/Avatar';

describe('Avatar', () => {
  it('displayName 첫 글자 대문자 표시', () => {
    render(<Avatar displayName="alice" />);
    expect(screen.getByText('A')).toBeInTheDocument();
  });

  it('같은 displayName → 항상 같은 색상 (결정적)', () => {
    const { container: c1 } = render(<Avatar displayName="Alice" />);
    const { container: c2 } = render(<Avatar displayName="Alice" />);
    const color1 = c1.firstElementChild?.getAttribute('style');
    const color2 = c2.firstElementChild?.getAttribute('style');
    expect(color1).toBe(color2);
  });

  it('size별 크기 적용 (sm/md/lg)', () => {
    const { container, rerender } = render(<Avatar displayName="A" size="sm" />);
    expect(container.firstElementChild).toHaveClass('w-8');

    rerender(<Avatar displayName="A" size="lg" />);
    expect(container.firstElementChild).toHaveClass('w-16');
  });
});
