'use client';

import { useRouter } from 'next/navigation';
import { WifiOff } from 'lucide-react';
import { Button } from '@/components/ui/Button';

interface ConnectionFailedProps {
  onRetry: () => void;
}

export function ConnectionFailed({ onRetry }: ConnectionFailedProps) {
  const router = useRouter();

  return (
    <main className="min-h-dvh flex items-center justify-center px-4">
      <div className="max-w-md text-center space-y-4">
        <WifiOff size={64} className="mx-auto text-accent-red" />
        <h2 className="text-xl font-bold">연결에 실패했습니다</h2>
        <p className="text-text-secondary">네트워크 상태를 확인하고 다시 시도해주세요</p>
        <div className="flex gap-3 justify-center">
          <Button onClick={onRetry} size="lg">
            다시 시도
          </Button>
          <Button onClick={() => router.push('/')} variant="secondary" size="lg">
            홈으로
          </Button>
        </div>
      </div>
    </main>
  );
}
