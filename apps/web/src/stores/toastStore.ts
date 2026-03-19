import { create } from 'zustand';

export type ToastType = 'info' | 'success' | 'warning' | 'error';

export interface Toast {
  id: string;
  type: ToastType;
  message: string;
  duration: number;
  createdAt: number;
}

interface ToastState {
  toasts: Toast[];
}

interface ToastActions {
  addToast(type: ToastType, message: string, duration?: number): string;
  removeToast(id: string): void;
  reset(): void;
}

const MAX_TOASTS = 5;

export const useToastStore = create<ToastState & ToastActions>()((set) => ({
  toasts: [],

  addToast(type, message, duration = 4000) {
    const id = crypto.randomUUID();
    set((state) => {
      const newToasts = [
        ...state.toasts,
        { id, type, message, duration, createdAt: Date.now() },
      ];
      if (newToasts.length > MAX_TOASTS) {
        return { toasts: newToasts.slice(newToasts.length - MAX_TOASTS) };
      }
      return { toasts: newToasts };
    });
    return id;
  },

  removeToast(id) {
    set((state) => ({
      toasts: state.toasts.filter((t) => t.id !== id),
    }));
  },

  reset() {
    set({ toasts: [] });
  },
}));
