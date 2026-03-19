import { describe, it, expect, beforeEach } from 'vitest';
import { useMediaStore, initialMediaState } from '@/stores/mediaStore';

describe('mediaStore', () => {
  beforeEach(() => {
    useMediaStore.setState(initialMediaState);
  });

  it('toggleAudio: isAudioEnabled 토글', () => {
    expect(useMediaStore.getState().isAudioEnabled).toBe(true);
    useMediaStore.getState().toggleAudio();
    expect(useMediaStore.getState().isAudioEnabled).toBe(false);
    useMediaStore.getState().toggleAudio();
    expect(useMediaStore.getState().isAudioEnabled).toBe(true);
  });

  it('toggleVideo: isVideoEnabled 토글', () => {
    expect(useMediaStore.getState().isVideoEnabled).toBe(true);
    useMediaStore.getState().toggleVideo();
    expect(useMediaStore.getState().isVideoEnabled).toBe(false);
    useMediaStore.getState().toggleVideo();
    expect(useMediaStore.getState().isVideoEnabled).toBe(true);
  });

  it('setScreenSharing(true, streamId): isScreenSharing + screenStreamId 설정', () => {
    useMediaStore.getState().setScreenSharing(true, 'screen-stream-1');
    const state = useMediaStore.getState();
    expect(state.isScreenSharing).toBe(true);
    expect(state.screenStreamId).toBe('screen-stream-1');
  });

  it('setScreenSharing(false): isScreenSharing false + screenStreamId null', () => {
    useMediaStore.getState().setScreenSharing(true, 'screen-stream-1');
    useMediaStore.getState().setScreenSharing(false);
    const state = useMediaStore.getState();
    expect(state.isScreenSharing).toBe(false);
    expect(state.screenStreamId).toBeNull();
  });

  it('setAvailableDevices: 디바이스 목록 저장', () => {
    const devices = [
      { deviceId: 'mic-1', kind: 'audioinput', label: 'Mic 1' },
      { deviceId: 'cam-1', kind: 'videoinput', label: 'Cam 1' },
    ] as MediaDeviceInfo[];
    useMediaStore.getState().setAvailableDevices(devices);
    expect(useMediaStore.getState().availableDevices).toEqual(devices);
  });

  it('reset: 모든 필드 초기화', () => {
    useMediaStore.getState().setLocalStream('stream-1');
    useMediaStore.getState().toggleAudio();
    useMediaStore.getState().setScreenSharing(true, 'screen-1');
    useMediaStore.getState().reset();
    expect(useMediaStore.getState()).toMatchObject(initialMediaState);
  });
});
