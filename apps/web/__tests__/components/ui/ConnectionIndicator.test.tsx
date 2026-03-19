import { describe, it, expect } from 'vitest';
import { render, screen } from '@testing-library/react';
import { ConnectionIndicator } from '@/components/ui/ConnectionIndicator';

describe('ConnectionIndicator', () => {
  it('connected → 녹색 dot', () => {
    const { container } = render(<ConnectionIndicator connectionState="connected" />);
    expect(container.firstElementChild).toHaveClass('bg-conn-good');
  });

  it('connecting → 회색 dot + animate-pulse', () => {
    const { container } = render(<ConnectionIndicator connectionState="connecting" />);
    expect(container.firstElementChild).toHaveClass('bg-conn-connecting');
    expect(container.firstElementChild).toHaveClass('animate-pulse');
  });

  it('disconnected → 노란색 dot', () => {
    const { container } = render(<ConnectionIndicator connectionState="disconnected" />);
    expect(container.firstElementChild).toHaveClass('bg-conn-warning');
  });

  it('failed → 빨간색 dot', () => {
    const { container } = render(<ConnectionIndicator connectionState="failed" />);
    expect(container.firstElementChild).toHaveClass('bg-conn-bad');
  });

  it('role="status" + aria-label 존재', () => {
    render(<ConnectionIndicator connectionState="connected" />);
    const el = screen.getByRole('status');
    expect(el).toHaveAttribute('aria-label', '연결 상태: 양호');
  });
});
