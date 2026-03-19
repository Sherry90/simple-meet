import { describe, it, expect, beforeEach, vi } from 'vitest';
import { useChatStore, initialChatState } from '@/stores/chatStore';

describe('chatStore', () => {
  beforeEach(() => {
    useChatStore.setState(initialChatState);
    vi.stubGlobal('crypto', {
      randomUUID: () => 'test-uuid-' + Math.random().toString(36).slice(2),
    });
  });

  it('addMessage: messages 배열에 추가, id 자동 생성', () => {
    useChatStore.getState().addMessage({
      userId: 'user-1',
      displayName: 'Alice',
      content: 'Hello',
      timestamp: 1000,
      isMine: false,
    });
    const messages = useChatStore.getState().messages;
    expect(messages).toHaveLength(1);
    expect(messages[0].content).toBe('Hello');
    expect(messages[0].id).toBeTruthy();
  });

  it('addMessage: 패널 닫혀있으면 unreadCount 증가', () => {
    expect(useChatStore.getState().isPanelOpen).toBe(false);
    useChatStore.getState().addMessage({
      userId: 'user-1',
      displayName: 'Alice',
      content: 'Hello',
      timestamp: 1000,
      isMine: false,
    });
    expect(useChatStore.getState().unreadCount).toBe(1);
  });

  it('addMessage: 패널 열려있으면 unreadCount 증가 안 함', () => {
    useChatStore.setState({ isPanelOpen: true });
    useChatStore.getState().addMessage({
      userId: 'user-1',
      displayName: 'Alice',
      content: 'Hello',
      timestamp: 1000,
      isMine: false,
    });
    expect(useChatStore.getState().unreadCount).toBe(0);
  });

  it('togglePanel: isPanelOpen 토글', () => {
    expect(useChatStore.getState().isPanelOpen).toBe(false);
    useChatStore.getState().togglePanel();
    expect(useChatStore.getState().isPanelOpen).toBe(true);
    useChatStore.getState().togglePanel();
    expect(useChatStore.getState().isPanelOpen).toBe(false);
  });

  it('togglePanel(open): unreadCount 0으로 리셋', () => {
    useChatStore.getState().addMessage({
      userId: 'user-1',
      displayName: 'Alice',
      content: 'Hello',
      timestamp: 1000,
      isMine: false,
    });
    expect(useChatStore.getState().unreadCount).toBe(1);
    useChatStore.getState().togglePanel(); // open
    expect(useChatStore.getState().unreadCount).toBe(0);
  });

  it('reset: 모든 필드 초기화', () => {
    useChatStore.getState().addMessage({
      userId: 'user-1',
      displayName: 'Alice',
      content: 'Hello',
      timestamp: 1000,
      isMine: false,
    });
    useChatStore.getState().togglePanel();
    useChatStore.getState().reset();
    expect(useChatStore.getState()).toMatchObject(initialChatState);
  });
});
