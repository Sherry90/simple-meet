import { describe, it, expect, vi } from 'vitest';
import { render, screen } from '@testing-library/react';
import userEvent from '@testing-library/user-event';
import { Button } from '@/components/ui/Button';

describe('Button', () => {
  it('variant별 스타일 적용 (primary/secondary/danger/ghost)', () => {
    const { rerender } = render(<Button variant="primary">OK</Button>);
    expect(screen.getByRole('button')).toHaveClass('bg-accent-blue');

    rerender(<Button variant="danger">OK</Button>);
    expect(screen.getByRole('button')).toHaveClass('bg-accent-red');
  });

  it('isLoading=true → Spinner 표시 + disabled', () => {
    render(<Button isLoading>Loading</Button>);
    const btn = screen.getByRole('button');
    expect(btn).toBeDisabled();
    expect(btn.querySelector('svg')).toBeInTheDocument();
  });

  it('size별 패딩/폰트 크기 적용', () => {
    const { rerender } = render(<Button size="sm">S</Button>);
    expect(screen.getByRole('button')).toHaveClass('text-sm');

    rerender(<Button size="lg">L</Button>);
    expect(screen.getByRole('button')).toHaveClass('text-lg');
  });
});
