'use client';

import { useRef, useCallback } from 'react';
import { streamRegistry } from '@/lib/streamRegistry';
import { useMediaStore } from '@/stores/mediaStore';
import { useRoomStore } from '@/stores/roomStore';
import { MeetErrorCode } from '@meet/shared';
import { mediaConstraints } from '@/lib/webrtc';
import type { PeerConnectionRef } from '@/types/peerConnection';

interface UseLocalMediaOptions {
  peerRefs: React.MutableRefObject<Map<string, PeerConnectionRef>>;
}

interface UseLocalMediaReturn {
  localStreamRef: React.MutableRefObject<MediaStream | null>;
  startMedia(constraints?: MediaStreamConstraints): Promise<void>;
  toggleAudio(): void;
  toggleVideo(): void;
  switchAudioDevice(deviceId: string): Promise<void>;
  switchVideoDevice(deviceId: string): Promise<void>;
  stopMedia(): void;
}

export function useLocalMedia({ peerRefs }: UseLocalMediaOptions): UseLocalMediaReturn {
  const localStreamRef = useRef<MediaStream | null>(null);

  const startMedia = useCallback(async (constraints?: MediaStreamConstraints) => {
    try {
      const stream = await navigator.mediaDevices.getUserMedia(
        constraints ?? mediaConstraints,
      );
      localStreamRef.current = stream;
      streamRegistry.set(stream.id, stream);
      useMediaStore.getState().setLocalStream(stream.id);
      useMediaStore.getState().setPermissionState('granted');

      const devices = await navigator.mediaDevices.enumerateDevices();
      useMediaStore.getState().setAvailableDevices(devices);
    } catch (err) {
      console.error('[useLocalMedia] getUserMedia failed:', err);
      useMediaStore.getState().setPermissionState('denied');
      useRoomStore.getState().setError(MeetErrorCode.PERMISSION_DENIED);
    }
  }, []);

  const toggleAudio = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const track = stream.getAudioTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    useMediaStore.getState().toggleAudio();
  }, []);

  const toggleVideo = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    const track = stream.getVideoTracks()[0];
    if (!track) return;
    track.enabled = !track.enabled;
    useMediaStore.getState().toggleVideo();
  }, []);

  const switchAudioDevice = useCallback(async (deviceId: string) => {
    const oldStream = localStreamRef.current;
    const oldAudioTrack = oldStream?.getAudioTracks()[0];

    const newStream = await navigator.mediaDevices.getUserMedia({
      audio: { deviceId: { exact: deviceId } },
    });
    const newTrack = newStream.getAudioTracks()[0];

    if (oldAudioTrack) {
      oldAudioTrack.stop();
      oldStream?.removeTrack(oldAudioTrack);
    }
    oldStream?.addTrack(newTrack);

    for (const ref of peerRefs.current.values()) {
      const sender = ref.pc.getSenders().find((s) => s.track?.kind === 'audio');
      if (sender) {
        await sender.replaceTrack(newTrack);
      }
    }

    useMediaStore.getState().setAudioDevice(deviceId);
  }, [peerRefs]);

  const switchVideoDevice = useCallback(async (deviceId: string) => {
    const oldStream = localStreamRef.current;
    const oldVideoTrack = oldStream?.getVideoTracks()[0];

    const newStream = await navigator.mediaDevices.getUserMedia({
      video: { deviceId: { exact: deviceId }, width: { ideal: 1920 }, height: { ideal: 1080 } },
    });
    const newTrack = newStream.getVideoTracks()[0];

    if (oldVideoTrack) {
      oldVideoTrack.stop();
      oldStream?.removeTrack(oldVideoTrack);
    }
    oldStream?.addTrack(newTrack);

    for (const ref of peerRefs.current.values()) {
      const sender = ref.pc.getSenders().find((s) => s.track?.kind === 'video');
      if (sender) {
        await sender.replaceTrack(newTrack);
      }
    }

    useMediaStore.getState().setVideoDevice(deviceId);
  }, [peerRefs]);

  const stopMedia = useCallback(() => {
    const stream = localStreamRef.current;
    if (!stream) return;
    stream.getTracks().forEach((track) => track.stop());
    streamRegistry.delete(stream.id);
    localStreamRef.current = null;
  }, []);

  return {
    localStreamRef,
    startMedia,
    toggleAudio,
    toggleVideo,
    switchAudioDevice,
    switchVideoDevice,
    stopMedia,
  };
}
