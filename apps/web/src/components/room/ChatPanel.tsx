'use client';

import { useState, useRef, useEffect, useCallback } from 'react';
import { X, Send } from 'lucide-react';
import { useChatStore, type ChatMessage } from '@/stores/chatStore';
import { useRoomStore } from '@/stores/roomStore';
import { CHAT_RATE_LIMIT_MS, MESSAGE_MAX_LENGTH } from '@meet/shared';

interface ChatPanelProps {
  onSendMessage: (content: string) => void;
  className?: string;
}

function formatTime(timestamp: number): string {
  return new Intl.DateTimeFormat('ko-KR', {
    hour: '2-digit',
    minute: '2-digit',
    hour12: false,
  }).format(new Date(timestamp));
}

function MessageBubble({
  message,
  showName,
}: {
  message: ChatMessage;
  showName: boolean;
}) {
  if (message.isMine) {
    return (
      <div className="flex flex-col items-end gap-0.5">
        <div className="bg-accent-blue/20 text-text-primary rounded-lg px-3 py-2 max-w-[80%]">
          <p className="text-sm break-words">{message.content}</p>
        </div>
        <span className="text-text-tertiary text-xs">{formatTime(message.timestamp)}</span>
      </div>
    );
  }

  return (
    <div className="flex flex-col items-start gap-0.5">
      {showName && (
        <span className="text-text-secondary text-xs font-medium ml-1">
          {message.displayName}
        </span>
      )}
      <div className="bg-surface-tertiary text-text-primary rounded-lg px-3 py-2 max-w-[80%]">
        <p className="text-sm break-words">{message.content}</p>
      </div>
      <span className="text-text-tertiary text-xs ml-1">{formatTime(message.timestamp)}</span>
    </div>
  );
}

export function ChatPanel({ onSendMessage, className = '' }: ChatPanelProps) {
  const isPanelOpen = useChatStore((s) => s.isPanelOpen);
  const messages = useChatStore((s) => s.messages);
  const togglePanel = useChatStore((s) => s.togglePanel);
  const resetUnread = useChatStore((s) => s.resetUnread);

  const [input, setInput] = useState('');
  const [isCooldown, setIsCooldown] = useState(false);
  const messagesEndRef = useRef<HTMLDivElement>(null);
  const scrollContainerRef = useRef<HTMLDivElement>(null);
  const inputRef = useRef<HTMLTextAreaElement>(null);

  // Reset unread when panel opens
  useEffect(() => {
    if (isPanelOpen) {
      resetUnread();
      inputRef.current?.focus();
    }
  }, [isPanelOpen, resetUnread]);

  // Auto-scroll
  useEffect(() => {
    const container = scrollContainerRef.current;
    if (!container) return;
    const isNearBottom =
      container.scrollHeight - container.scrollTop - container.clientHeight < 100;
    if (isNearBottom) {
      messagesEndRef.current?.scrollIntoView({ behavior: 'smooth' });
    }
  }, [messages]);

  const handleSend = useCallback(() => {
    const trimmed = input.trim();
    if (!trimmed || isCooldown) return;

    onSendMessage(trimmed);
    setInput('');
    setIsCooldown(true);
    setTimeout(() => setIsCooldown(false), CHAT_RATE_LIMIT_MS);
  }, [input, isCooldown, onSendMessage]);

  const handleKeyDown = (e: React.KeyboardEvent) => {
    if (e.key === 'Enter' && !e.shiftKey) {
      e.preventDefault();
      handleSend();
    }
    if (e.key === 'Escape') {
      togglePanel();
    }
  };

  if (!isPanelOpen) return null;

  return (
    <div
      className={`
        fixed inset-0 z-40 bg-surface-primary flex flex-col
        lg:relative lg:inset-auto lg:z-auto lg:w-80 lg:border-l lg:border-border-default
        ${className}
      `}
      role="log"
      aria-live="polite"
      aria-label="채팅 메시지"
    >
      {/* Header */}
      <div className="flex items-center justify-between px-4 py-3 border-b border-border-default">
        <h2 className="font-semibold">채팅</h2>
        <button
          onClick={togglePanel}
          className="text-text-tertiary hover:text-text-primary"
          aria-label="채팅 닫기"
        >
          <X size={20} />
        </button>
      </div>

      {/* Messages */}
      <div ref={scrollContainerRef} className="flex-1 overflow-y-auto p-4 space-y-3">
        {messages.map((msg, i) => {
          const prev = messages[i - 1];
          const showName = !msg.isMine && prev?.userId !== msg.userId;
          return <MessageBubble key={msg.id} message={msg} showName={showName} />;
        })}
        <div ref={messagesEndRef} />
      </div>

      {/* Input */}
      <div className="px-4 py-3 border-t border-border-default">
        <div className="flex gap-2">
          <textarea
            ref={inputRef}
            value={input}
            onChange={(e) => setInput(e.target.value.slice(0, MESSAGE_MAX_LENGTH))}
            onKeyDown={handleKeyDown}
            placeholder="메시지 입력"
            aria-label="메시지 입력"
            rows={1}
            className="flex-1 bg-surface-tertiary border border-border-default rounded-lg px-3 py-2 text-sm text-text-primary placeholder:text-text-tertiary focus:outline-none focus:border-border-focus resize-none"
          />
          <button
            onClick={handleSend}
            disabled={!input.trim() || isCooldown}
            className="min-w-11 min-h-11 flex items-center justify-center bg-accent-blue text-white rounded-lg disabled:opacity-50 disabled:cursor-not-allowed"
            aria-label="전송"
          >
            <Send size={18} />
          </button>
        </div>
      </div>
    </div>
  );
}
