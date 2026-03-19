import { create } from 'zustand';
import { MeetErrorCode } from '@meet/shared';

export interface PeerInfo {
  userId: string;
  displayName: string;
  connectionState: RTCPeerConnectionState;
  iceConnectionState: RTCIceConnectionState;
  isAudioEnabled: boolean;
  isVideoEnabled: boolean;
  isScreenSharing: boolean;
  streamId: string | null;
  isPolite: boolean;
}

interface RoomState {
  roomId: string | null;
  myUserId: string | null;
  myDisplayName: string | null;
  connectionStatus: 'idle' | 'connecting' | 'connected' | 'disconnected' | 'error';
  peers: Record<string, PeerInfo>;
  error: MeetErrorCode | null;
}

interface RoomActions {
  setRoom(roomId: string, myUserId: string, myDisplayName: string): void;
  addPeer(peer: PeerInfo): void;
  removePeer(userId: string): void;
  removeAllPeers(): void;
  setStreamId(userId: string, streamId: string | null): void;
  updateConnectionState(userId: string, state: RTCPeerConnectionState): void;
  updateIceConnectionState(userId: string, state: RTCIceConnectionState): void;
  togglePeerMedia(userId: string, kind: 'audio' | 'video' | 'screenShare', enabled: boolean): void;
  setConnectionStatus(status: RoomState['connectionStatus']): void;
  setError(error: MeetErrorCode | null): void;
  reset(): void;
}

export const initialRoomState: RoomState = {
  roomId: null,
  myUserId: null,
  myDisplayName: null,
  connectionStatus: 'idle',
  peers: {},
  error: null,
};

export const useRoomStore = create<RoomState & RoomActions>()((set) => ({
  ...initialRoomState,

  setRoom(roomId, myUserId, myDisplayName) {
    set({ roomId, myUserId, myDisplayName });
  },

  addPeer(peer) {
    set((state) => ({
      peers: { ...state.peers, [peer.userId]: peer },
    }));
  },

  removePeer(userId) {
    set((state) => {
      const { [userId]: _, ...rest } = state.peers;
      return { peers: rest };
    });
  },

  removeAllPeers() {
    set({ peers: {} });
  },

  setStreamId(userId, streamId) {
    set((state) => {
      const peer = state.peers[userId];
      if (!peer) return state;
      return {
        peers: { ...state.peers, [userId]: { ...peer, streamId } },
      };
    });
  },

  updateConnectionState(userId, connectionState) {
    set((state) => {
      const peer = state.peers[userId];
      if (!peer) return state;
      return {
        peers: { ...state.peers, [userId]: { ...peer, connectionState } },
      };
    });
  },

  updateIceConnectionState(userId, iceConnectionState) {
    set((state) => {
      const peer = state.peers[userId];
      if (!peer) return state;
      return {
        peers: { ...state.peers, [userId]: { ...peer, iceConnectionState } },
      };
    });
  },

  togglePeerMedia(userId, kind, enabled) {
    set((state) => {
      const peer = state.peers[userId];
      if (!peer) return state;
      const updated = { ...peer };
      if (kind === 'audio') updated.isAudioEnabled = enabled;
      else if (kind === 'video') updated.isVideoEnabled = enabled;
      else if (kind === 'screenShare') updated.isScreenSharing = enabled;
      return {
        peers: { ...state.peers, [userId]: updated },
      };
    });
  },

  setConnectionStatus(connectionStatus) {
    set({ connectionStatus });
  },

  setError(error) {
    set({ error });
  },

  reset() {
    set(initialRoomState);
  },
}));
