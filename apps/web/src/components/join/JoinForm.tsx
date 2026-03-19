'use client';

import { useState, useEffect } from 'react';
import { displayNameSchema } from '@meet/shared';
import { useMediaStore } from '@/stores/mediaStore';
import { Button } from '@/components/ui/Button';
import { DevicePreview } from './DevicePreview';
import { browserFeatures } from '@/lib/browser';

type JoinFormState = 'idle' | 'requesting-permission' | 'joining';

interface JoinFormProps {
  roomId: string;
  onJoin: (displayName: string) => void;
  startMedia: (constraints?: MediaStreamConstraints) => Promise<void>;
  switchAudioDevice: (deviceId: string) => Promise<void>;
  switchVideoDevice: (deviceId: string) => Promise<void>;
}

export function JoinForm({
  roomId,
  onJoin,
  startMedia,
  switchAudioDevice,
  switchVideoDevice,
}: JoinFormProps) {
  const [displayName, setDisplayName] = useState('');
  const [error, setError] = useState('');
  const [formState, setFormState] = useState<JoinFormState>('idle');
  const localStreamId = useMediaStore((s) => s.localStreamId);
  const permissionState = useMediaStore((s) => s.permissionState);

  // Desktop: auto-request media on mount
  useEffect(() => {
    if (!browserFeatures.isIOS && !localStreamId) {
      startMedia();
    }
  }, []);

  const handleRequestPermission = async () => {
    setFormState('requesting-permission');
    await startMedia();
    setFormState('idle');
  };

  const handleSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    const trimmed = displayName.trim();

    const result = displayNameSchema.safeParse(trimmed);
    if (!result.success) {
      setError(result.error.errors[0]?.message ?? '닉네임을 확인해주세요');
      return;
    }

    setFormState('joining');

    // If no stream yet (iOS), get media first
    if (!localStreamId) {
      await startMedia();
      if (useMediaStore.getState().permissionState === 'denied') {
        setFormState('idle');
        return;
      }
    }

    onJoin(trimmed);
  };

  return (
    <main className="min-h-dvh flex items-center justify-center px-4">
      <div className="w-full max-w-md space-y-6">
        <div className="text-center">
          <h1 className="text-xl font-bold">회의 참가</h1>
          <p className="text-text-secondary text-sm mt-1">방 코드: {roomId}</p>
        </div>

        <DevicePreview
          onSwitchAudio={switchAudioDevice}
          onSwitchVideo={switchVideoDevice}
        />

        {/* iOS: manual permission button */}
        {browserFeatures.isIOS && !localStreamId && permissionState !== 'denied' && (
          <Button
            onClick={handleRequestPermission}
            variant="secondary"
            className="w-full"
            isLoading={formState === 'requesting-permission'}
          >
            카메라 미리보기
          </Button>
        )}

        <form onSubmit={handleSubmit} className="space-y-4">
          <div className="space-y-2">
            <input
              type="text"
              placeholder="닉네임 입력"
              value={displayName}
              onChange={(e) => {
                setDisplayName(e.target.value);
                setError('');
              }}
              maxLength={50}
              className="w-full px-4 py-3 bg-surface-tertiary border border-border-default rounded-lg text-text-primary placeholder:text-text-tertiary focus:outline-none focus:border-border-focus"
            />
            {error && <p className="text-accent-red text-sm">{error}</p>}
          </div>

          <Button
            type="submit"
            size="lg"
            className="w-full"
            disabled={!displayName.trim()}
            isLoading={formState === 'joining'}
          >
            입장
          </Button>
        </form>
      </div>
    </main>
  );
}
