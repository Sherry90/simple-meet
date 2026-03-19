import { create } from 'zustand';

interface MediaState {
  isAudioEnabled: boolean;
  isVideoEnabled: boolean;
  isScreenSharing: boolean;
  localStreamId: string | null;
  screenStreamId: string | null;
  audioDeviceId: string | null;
  videoDeviceId: string | null;
  availableDevices: MediaDeviceInfo[];
  permissionState: 'prompt' | 'granted' | 'denied' | null;
}

interface MediaActions {
  setLocalStream(streamId: string): void;
  toggleAudio(): void;
  toggleVideo(): void;
  setScreenSharing(active: boolean, streamId?: string): void;
  setAudioDevice(deviceId: string): void;
  setVideoDevice(deviceId: string): void;
  setAvailableDevices(devices: MediaDeviceInfo[]): void;
  setPermissionState(state: MediaState['permissionState']): void;
  reset(): void;
}

export const initialMediaState: MediaState = {
  isAudioEnabled: true,
  isVideoEnabled: true,
  isScreenSharing: false,
  localStreamId: null,
  screenStreamId: null,
  audioDeviceId: null,
  videoDeviceId: null,
  availableDevices: [],
  permissionState: null,
};

export const useMediaStore = create<MediaState & MediaActions>()((set) => ({
  ...initialMediaState,

  setLocalStream(streamId) {
    set({ localStreamId: streamId });
  },

  toggleAudio() {
    set((state) => ({ isAudioEnabled: !state.isAudioEnabled }));
  },

  toggleVideo() {
    set((state) => ({ isVideoEnabled: !state.isVideoEnabled }));
  },

  setScreenSharing(active, streamId) {
    set({
      isScreenSharing: active,
      screenStreamId: active && streamId ? streamId : null,
    });
  },

  setAudioDevice(deviceId) {
    set({ audioDeviceId: deviceId });
  },

  setVideoDevice(deviceId) {
    set({ videoDeviceId: deviceId });
  },

  setAvailableDevices(devices) {
    set({ availableDevices: devices });
  },

  setPermissionState(permissionState) {
    set({ permissionState });
  },

  reset() {
    set(initialMediaState);
  },
}));
