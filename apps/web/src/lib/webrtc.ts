import { VIDEO_MAX_BITRATE } from '@meet/shared';
import type { PeerConnectionRef } from '@/types/peerConnection';
import { streamRegistry } from '@/lib/streamRegistry';
import { useRoomStore } from '@/stores/roomStore';

export function createPeerConnectionRef(
  remoteUserId: string,
  options: { isPolite: boolean; iceServers: RTCIceServer[] },
): PeerConnectionRef {
  const pc = new RTCPeerConnection({ iceServers: options.iceServers });

  return {
    pc,
    remoteUserId,
    iceCandidateBuffer: [],
    makingOffer: false,
    ignoreOffer: false,
    isSettingRemoteAnswerPending: false,
    isPolite: options.isPolite,
    restartAttempts: 0,
    hasRemoteDescription: false,
  };
}

export async function applyBitrateSettings(pc: RTCPeerConnection) {
  const sender = pc.getSenders().find((s) => s.track?.kind === 'video');
  if (!sender) return;
  const params = sender.getParameters();
  if (!params.encodings.length) params.encodings = [{}];
  params.encodings[0] = {
    ...params.encodings[0],
    maxBitrate: VIDEO_MAX_BITRATE,
    maxFramerate: 30,
  };
  params.degradationPreference = 'maintain-resolution';
  await sender.setParameters(params);
}

export function preferH264(pc: RTCPeerConnection) {
  const transceivers = pc.getTransceivers();
  for (const t of transceivers) {
    if (t.sender.track?.kind !== 'video') continue;
    const codecs = RTCRtpSender.getCapabilities?.('video')?.codecs ?? [];
    const h264 = codecs.filter((c) => c.mimeType === 'video/H264');
    const others = codecs.filter((c) => c.mimeType !== 'video/H264');
    if (h264.length > 0 && t.setCodecPreferences) {
      t.setCodecPreferences([...h264, ...others]);
    }
  }
}

export function setupConnectionMonitoring(ref: PeerConnectionRef) {
  const { pc } = ref;
  const { updateIceConnectionState, updateConnectionState, setStreamId } =
    useRoomStore.getState();

  pc.oniceconnectionstatechange = () => {
    updateIceConnectionState(ref.remoteUserId, pc.iceConnectionState);

    if (pc.iceConnectionState === 'failed') {
      if (ref.restartAttempts < 3) {
        ref.restartAttempts++;
        pc.restartIce();
      } else {
        updateConnectionState(ref.remoteUserId, 'failed');
      }
    }
    if (pc.iceConnectionState === 'connected') {
      ref.restartAttempts = 0;
    }
  };

  pc.onconnectionstatechange = () => {
    updateConnectionState(ref.remoteUserId, pc.connectionState);
  };

  pc.ontrack = (event) => {
    const stream = event.streams[0];
    if (stream) {
      streamRegistry.set(stream.id, stream);
      setStreamId(ref.remoteUserId, stream.id);
    }
  };
}

export function drainIceCandidateBuffer(ref: PeerConnectionRef) {
  for (const candidate of ref.iceCandidateBuffer) {
    ref.pc.addIceCandidate(candidate).catch(() => {});
  }
  ref.iceCandidateBuffer = [];
}

export const mediaConstraints: MediaStreamConstraints = {
  audio: {
    echoCancellation: true,
    noiseSuppression: true,
    autoGainControl: true,
  },
  video: {
    width: { ideal: 1920 },
    height: { ideal: 1080 },
    frameRate: { ideal: 30 },
    facingMode: 'user',
  },
};
