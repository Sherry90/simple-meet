'use client';

import { useEffect, useRef, useState } from 'react';
import { useMediaStore } from '@/stores/mediaStore';
import { streamRegistry } from '@/lib/streamRegistry';
import { Avatar } from '@/components/ui/Avatar';

interface DevicePreviewProps {
  onSwitchAudio?: (deviceId: string) => Promise<void>;
  onSwitchVideo?: (deviceId: string) => Promise<void>;
  className?: string;
}

export function DevicePreview({
  onSwitchAudio,
  onSwitchVideo,
  className = '',
}: DevicePreviewProps) {
  const videoRef = useRef<HTMLVideoElement>(null);
  const localStreamId = useMediaStore((s) => s.localStreamId);
  const isVideoEnabled = useMediaStore((s) => s.isVideoEnabled);
  const availableDevices = useMediaStore((s) => s.availableDevices);
  const audioDeviceId = useMediaStore((s) => s.audioDeviceId);
  const videoDeviceId = useMediaStore((s) => s.videoDeviceId);
  const permissionState = useMediaStore((s) => s.permissionState);
  const [audioLevel, setAudioLevel] = useState(0);

  useEffect(() => {
    const video = videoRef.current;
    if (!video) return;
    const stream = localStreamId ? streamRegistry.get(localStreamId) : null;
    video.srcObject = stream ?? null;
  }, [localStreamId]);

  // Audio level meter
  useEffect(() => {
    if (!localStreamId) return;
    const stream = streamRegistry.get(localStreamId);
    if (!stream) return;

    const audioTrack = stream.getAudioTracks()[0];
    if (!audioTrack) return;

    let animationId: number;
    try {
      const audioContext = new AudioContext();
      const analyser = audioContext.createAnalyser();
      const source = audioContext.createMediaStreamSource(stream);
      source.connect(analyser);
      analyser.fftSize = 256;
      const dataArray = new Uint8Array(analyser.frequencyBinCount);

      function updateLevel() {
        analyser.getByteFrequencyData(dataArray);
        const average = dataArray.reduce((a, b) => a + b, 0) / dataArray.length;
        setAudioLevel(Math.min(average / 128, 1));
        animationId = requestAnimationFrame(updateLevel);
      }
      updateLevel();

      return () => {
        cancelAnimationFrame(animationId);
        audioContext.close();
      };
    } catch {
      // AudioContext not available
    }
  }, [localStreamId]);

  const audioInputs = availableDevices.filter((d) => d.kind === 'audioinput');
  const videoInputs = availableDevices.filter((d) => d.kind === 'videoinput');

  const showVideo = localStreamId && isVideoEnabled;

  return (
    <div className={`space-y-3 ${className}`}>
      <div className="relative aspect-video bg-surface-secondary rounded-lg overflow-hidden">
        <video
          ref={videoRef}
          autoPlay
          playsInline
          muted
          className={`w-full h-full object-cover ${!showVideo ? 'hidden' : ''}`}
          style={{ transform: 'scaleX(-1)' }}
        />

        {!showVideo && (
          <div className="w-full h-full flex flex-col items-center justify-center gap-2 text-text-tertiary">
            {permissionState === 'denied' ? (
              <p className="text-sm">카메라 권한이 필요합니다</p>
            ) : localStreamId ? (
              <>
                <Avatar displayName="나" size="lg" />
                <p className="text-sm">카메라가 꺼져 있습니다</p>
              </>
            ) : (
              <p className="text-sm">카메라 미리보기를 클릭하세요</p>
            )}
          </div>
        )}
      </div>

      {/* Audio level */}
      {localStreamId && (
        <div className="h-1 bg-surface-tertiary rounded-full overflow-hidden">
          <div
            className="h-full bg-accent-green rounded-full"
            style={{ width: `${audioLevel * 100}%` }}
          />
        </div>
      )}

      {/* Device selectors */}
      {audioInputs.length > 0 && (
        <select
          value={audioDeviceId ?? ''}
          onChange={(e) => onSwitchAudio?.(e.target.value)}
          className="w-full bg-surface-tertiary border border-border-default rounded-lg px-3 py-2 text-sm text-text-primary"
        >
          {audioInputs.map((d) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || `마이크 ${d.deviceId.slice(0, 4)}`}
            </option>
          ))}
        </select>
      )}
      {videoInputs.length > 0 && (
        <select
          value={videoDeviceId ?? ''}
          onChange={(e) => onSwitchVideo?.(e.target.value)}
          className="w-full bg-surface-tertiary border border-border-default rounded-lg px-3 py-2 text-sm text-text-primary"
        >
          {videoInputs.map((d) => (
            <option key={d.deviceId} value={d.deviceId}>
              {d.label || `카메라 ${d.deviceId.slice(0, 4)}`}
            </option>
          ))}
        </select>
      )}
    </div>
  );
}
