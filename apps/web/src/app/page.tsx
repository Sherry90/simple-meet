'use client';

import { useState } from 'react';
import { useRouter } from 'next/navigation';
import { generateRoomCode, roomCodeSchema } from '@meet/shared';
import { Button } from '@/components/ui/Button';

export default function HomePage() {
  const router = useRouter();
  const [roomCode, setRoomCode] = useState('');
  const [error, setError] = useState('');

  const handleCreateRoom = () => {
    const code = generateRoomCode();
    router.push(`/room/${code}`);
  };

  const handleJoinRoom = () => {
    const trimmed = roomCode.trim().toUpperCase();
    const result = roomCodeSchema.safeParse(trimmed);
    if (!result.success) {
      setError('방 코드 형식: ABC-D23 (하이픈 포함 7자)');
      return;
    }
    setError('');
    router.push(`/room/${trimmed}`);
  };

  return (
    <main className="min-h-dvh flex items-center justify-center px-4">
      <div className="w-full max-w-md space-y-8 text-center">
        <div>
          <h1 className="text-2xl font-bold">Simple Meet</h1>
          <p className="text-text-secondary mt-2">WebRTC 화상회의</p>
        </div>

        <div className="space-y-4">
          <Button onClick={handleCreateRoom} size="lg" className="w-full">
            새 회의 시작
          </Button>

          <div className="flex items-center gap-3">
            <div className="flex-1 h-px bg-border-default" />
            <span className="text-text-tertiary text-sm">또는</span>
            <div className="flex-1 h-px bg-border-default" />
          </div>

          <div className="space-y-2">
            <input
              type="text"
              placeholder="방 코드 입력 (예: ABC-D23)"
              value={roomCode}
              onChange={(e) => {
                setRoomCode(e.target.value);
                setError('');
              }}
              onKeyDown={(e) => e.key === 'Enter' && handleJoinRoom()}
              className="w-full px-4 py-3 bg-surface-tertiary border border-border-default rounded-lg text-text-primary placeholder:text-text-tertiary focus:outline-none focus:border-border-focus"
              maxLength={7}
            />
            {error && <p className="text-accent-red text-sm">{error}</p>}
            <Button
              onClick={handleJoinRoom}
              variant="secondary"
              size="lg"
              className="w-full"
              disabled={!roomCode.trim()}
            >
              방 참가
            </Button>
          </div>
        </div>
      </div>
    </main>
  );
}
