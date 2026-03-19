'use client';

import { VideoOff } from 'lucide-react';
import { Button } from '@/components/ui/Button';

function getBrowserGuide(): string {
  if (typeof navigator === 'undefined') return '';
  const ua = navigator.userAgent;
  if (/Chrome/.test(ua) && !/Edg/.test(ua)) {
    return '주소 표시줄 왼쪽의 자물쇠 아이콘 → 사이트 설정 → 카메라/마이크 허용';
  }
  if (/Safari/.test(ua) && !/Chrome/.test(ua)) {
    return '설정 → Safari → 카메라/마이크 → 허용';
  }
  return '브라우저 설정에서 카메라/마이크 권한을 허용해주세요';
}

interface PermissionsDeniedProps {
  onRetry: () => void;
}

export function PermissionsDenied({ onRetry }: PermissionsDeniedProps) {
  return (
    <main className="min-h-dvh flex items-center justify-center px-4">
      <div className="max-w-md text-center space-y-4">
        <VideoOff size={64} className="mx-auto text-accent-red" />
        <h2 className="text-xl font-bold">카메라/마이크 권한이 필요합니다</h2>
        <p className="text-text-secondary">{getBrowserGuide()}</p>
        <Button onClick={onRetry} size="lg">
          다시 시도
        </Button>
      </div>
    </main>
  );
}
