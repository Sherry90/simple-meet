'use client';

import { useRouter } from 'next/navigation';
import { Users } from 'lucide-react';
import { Button } from '@/components/ui/Button';

interface RoomFullProps {
  maxParticipants: number;
}

export function RoomFull({ maxParticipants }: RoomFullProps) {
  const router = useRouter();

  return (
    <main className="min-h-dvh flex items-center justify-center px-4">
      <div className="max-w-md text-center space-y-4">
        <Users size={64} className="mx-auto text-accent-yellow" />
        <h2 className="text-xl font-bold">방이 가득 찼습니다</h2>
        <p className="text-text-secondary">최대 {maxParticipants}명까지 참가할 수 있습니다</p>
        <Button onClick={() => router.push('/')} size="lg">
          홈으로 돌아가기
        </Button>
      </div>
    </main>
  );
}
