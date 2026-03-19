'use client';

import { useEffect } from 'react';
import { X } from 'lucide-react';
import { useToastStore, type Toast as ToastData, type ToastType } from '@/stores/toastStore';

const typeColors: Record<ToastType, string> = {
  info: 'bg-accent-blue',
  success: 'bg-accent-green',
  warning: 'bg-accent-yellow',
  error: 'bg-accent-red',
};

function ToastItem({ toast }: { toast: ToastData }) {
  const removeToast = useToastStore((s) => s.removeToast);

  useEffect(() => {
    const timer = setTimeout(() => removeToast(toast.id), toast.duration);
    return () => clearTimeout(timer);
  }, [toast.id, toast.duration, removeToast]);

  const isUrgent = toast.type === 'error' || toast.type === 'warning';

  return (
    <div
      role={isUrgent ? 'alert' : 'status'}
      aria-live={isUrgent ? 'assertive' : 'polite'}
      className="flex items-center gap-3 bg-surface-secondary border border-border-default rounded-lg px-4 py-3 shadow-md animate-[slideIn_200ms_ease-out]"
    >
      <div className={`w-2 h-2 rounded-full shrink-0 ${typeColors[toast.type]}`} />
      <span className="text-text-primary text-sm flex-1">{toast.message}</span>
      <button
        onClick={() => removeToast(toast.id)}
        className="text-text-tertiary hover:text-text-primary shrink-0"
        aria-label="닫기"
      >
        <X size={16} />
      </button>
    </div>
  );
}

export function ToastContainer() {
  const toasts = useToastStore((s) => s.toasts);

  if (toasts.length === 0) return null;

  return (
    <div className="fixed top-4 right-4 z-50 flex flex-col gap-2 max-sm:top-auto max-sm:bottom-16 max-sm:right-4 max-sm:left-4">
      {toasts.map((toast) => (
        <ToastItem key={toast.id} toast={toast} />
      ))}
    </div>
  );
}
