import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useToastStore } from '@/stores/toastStore';

describe('toastStore', () => {
  beforeEach(() => {
    useToastStore.setState({ toasts: [] });
    vi.stubGlobal('crypto', {
      randomUUID: () => 'test-uuid-' + Math.random().toString(36).slice(2),
    });
  });

  it('addToast: toasts 배열에 추가, id 자동 생성', () => {
    const id = useToastStore.getState().addToast('info', '테스트 메시지');
    const toasts = useToastStore.getState().toasts;
    expect(toasts).toHaveLength(1);
    expect(toasts[0].type).toBe('info');
    expect(toasts[0].message).toBe('테스트 메시지');
    expect(toasts[0].duration).toBe(4000);
    expect(id).toBeTruthy();
  });

  it('addToast: 5개 초과 시 가장 오래된 토스트 제거 (FIFO)', () => {
    for (let i = 0; i < 6; i++) {
      useToastStore.getState().addToast('info', `msg-${i}`);
    }
    const toasts = useToastStore.getState().toasts;
    expect(toasts).toHaveLength(5);
    expect(toasts[0].message).toBe('msg-1');
    expect(toasts[4].message).toBe('msg-5');
  });

  it('removeToast: id로 특정 토스트 제거', () => {
    const id = useToastStore.getState().addToast('info', '삭제 대상');
    useToastStore.getState().addToast('info', '유지');
    useToastStore.getState().removeToast(id);
    const toasts = useToastStore.getState().toasts;
    expect(toasts).toHaveLength(1);
    expect(toasts[0].message).toBe('유지');
  });

  it('reset: 모든 토스트 제거', () => {
    useToastStore.getState().addToast('info', 'msg-1');
    useToastStore.getState().addToast('error', 'msg-2');
    useToastStore.getState().reset();
    expect(useToastStore.getState().toasts).toHaveLength(0);
  });
});
