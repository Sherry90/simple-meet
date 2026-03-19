export interface PeerConnectionRef {
  pc: RTCPeerConnection;
  remoteUserId: string;
  iceCandidateBuffer: RTCIceCandidateInit[];
  makingOffer: boolean;
  ignoreOffer: boolean;
  isSettingRemoteAnswerPending: boolean;
  isPolite: boolean;
  restartAttempts: number;
  hasRemoteDescription: boolean;
}
