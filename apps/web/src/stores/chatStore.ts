import { create } from 'zustand';

export interface ChatMessage {
  id: string;
  userId: string;
  displayName: string;
  content: string;
  timestamp: number;
  isMine: boolean;
}

interface ChatState {
  messages: ChatMessage[];
  unreadCount: number;
  isPanelOpen: boolean;
}

interface ChatActions {
  addMessage(msg: Omit<ChatMessage, 'id'>): void;
  togglePanel(): void;
  resetUnread(): void;
  reset(): void;
}

export const initialChatState: ChatState = {
  messages: [],
  unreadCount: 0,
  isPanelOpen: false,
};

export const useChatStore = create<ChatState & ChatActions>()((set) => ({
  ...initialChatState,

  addMessage(msg) {
    set((state) => {
      const message: ChatMessage = {
        ...msg,
        id: crypto.randomUUID(),
      };
      return {
        messages: [...state.messages, message],
        unreadCount: state.isPanelOpen ? state.unreadCount : state.unreadCount + 1,
      };
    });
  },

  togglePanel() {
    set((state) => {
      const willOpen = !state.isPanelOpen;
      return {
        isPanelOpen: willOpen,
        unreadCount: willOpen ? 0 : state.unreadCount,
      };
    });
  },

  resetUnread() {
    set({ unreadCount: 0 });
  },

  reset() {
    set(initialChatState);
  },
}));
