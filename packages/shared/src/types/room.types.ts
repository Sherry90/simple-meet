export interface Participant {
  userId: string;
  displayName: string;
  isAudioEnabled: boolean;
  isVideoEnabled: boolean;
  joinedAt: number;
  isPolite: boolean;
}
