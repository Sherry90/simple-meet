'use client';

import { useRef, useCallback } from 'react';
import type { PeerConnectionRef } from '@/types/peerConnection';
import type { MeetSocket } from '@/lib/socket';
import {
  createPeerConnectionRef,
  setupConnectionMonitoring,
  drainIceCandidateBuffer,
  applyBitrateSettings,
  preferH264,
} from '@/lib/webrtc';
import { streamRegistry } from '@/lib/streamRegistry';
import { useRoomStore } from '@/stores/roomStore';

interface UsePeerConnectionReturn {
  peerRefs: React.MutableRefObject<Map<string, PeerConnectionRef>>;
  createPeerConnection(
    userId: string,
    opts: { isPolite: boolean; iceServers: RTCIceServer[] },
  ): PeerConnectionRef;
  addLocalTracksToPC(pc: RTCPeerConnection, localStream: MediaStream | null): void;
  cleanupPeer(userId: string): void;
  cleanupAllPeers(): void;
  setupPCSocketHandlers(socket: MeetSocket): () => void;
}

export function usePeerConnection(): UsePeerConnectionReturn {
  const peerRefs = useRef<Map<string, PeerConnectionRef>>(new Map());
  const socketRef = useRef<MeetSocket | null>(null);

  const createPeerConnection = useCallback(
    (userId: string, opts: { isPolite: boolean; iceServers: RTCIceServer[] }) => {
      const existing = peerRefs.current.get(userId);
      if (existing) {
        existing.pc.close();
      }

      const ref = createPeerConnectionRef(userId, opts);
      peerRefs.current.set(userId, ref);
      setupConnectionMonitoring(ref);

      // Setup negotiation and ICE handlers immediately
      const socket = socketRef.current;
      if (socket) {
        ref.pc.onnegotiationneeded = async () => {
          try {
            ref.makingOffer = true;
            await ref.pc.setLocalDescription();
            const roomId = useRoomStore.getState().roomId;
            if (roomId) {
              socket.emit('webrtc:offer', {
                roomId,
                targetUserId: ref.remoteUserId,
                sdp: ref.pc.localDescription!,
              });
            }
          } catch (e) {
            console.error('[PN] negotiation failed:', e);
          } finally {
            ref.makingOffer = false;
          }
        };

        ref.pc.onicecandidate = (event) => {
          if (event.candidate) {
            const roomId = useRoomStore.getState().roomId;
            if (roomId) {
              socket.emit('webrtc:ice', {
                roomId,
                targetUserId: ref.remoteUserId,
                candidate: event.candidate.toJSON(),
              });
            }
          }
        };
      }

      return ref;
    },
    [],
  );

  const addLocalTracksToPC = useCallback(
    (pc: RTCPeerConnection, localStream: MediaStream | null) => {
      if (!localStream) return;
      for (const track of localStream.getTracks()) {
        pc.addTrack(track, localStream);
      }
      preferH264(pc);
    },
    [],
  );

  const cleanupPeer = useCallback((userId: string) => {
    const ref = peerRefs.current.get(userId);
    if (!ref) return;
    ref.pc.close();
    peerRefs.current.delete(userId);
  }, []);

  const cleanupAllPeers = useCallback(() => {
    for (const [userId, ref] of peerRefs.current) {
      ref.pc.close();
      const peer = useRoomStore.getState().peers[userId];
      if (peer?.streamId) {
        streamRegistry.delete(peer.streamId);
      }
    }
    useRoomStore.getState().removeAllPeers();
    peerRefs.current.clear();
  }, []);

  const setupPCSocketHandlers = useCallback(
    (socket: MeetSocket): (() => void) => {
      // Store socket ref for createPeerConnection to use
      socketRef.current = socket;

      const handleOffer = async (data: { fromUserId: string; sdp: RTCSessionDescriptionInit }) => {
        const ref = peerRefs.current.get(data.fromUserId);
        if (!ref) return;

        try {
          const offerCollision =
            ref.makingOffer || ref.pc.signalingState !== 'stable';
          ref.ignoreOffer = !ref.isPolite && offerCollision;
          if (ref.ignoreOffer) return;

          await ref.pc.setRemoteDescription(data.sdp);
          ref.hasRemoteDescription = true;
          drainIceCandidateBuffer(ref);

          const answer = await ref.pc.createAnswer();
          await ref.pc.setLocalDescription(answer);

          const roomId = useRoomStore.getState().roomId;
          if (roomId) {
            socket.emit('webrtc:answer', {
              roomId,
              targetUserId: data.fromUserId,
              sdp: ref.pc.localDescription!,
            });
          }
        } catch (e) {
          console.error('[PN] handleOffer failed:', e);
        }
      };

      const handleAnswer = async (data: { fromUserId: string; sdp: RTCSessionDescriptionInit }) => {
        const ref = peerRefs.current.get(data.fromUserId);
        if (!ref) return;

        try {
          await ref.pc.setRemoteDescription(data.sdp);
          ref.hasRemoteDescription = true;
          drainIceCandidateBuffer(ref);
          await applyBitrateSettings(ref.pc);
        } catch (e) {
          console.error('[PN] handleAnswer failed:', e);
        }
      };

      const handleIce = async (data: { fromUserId: string; candidate: RTCIceCandidateInit }) => {
        const ref = peerRefs.current.get(data.fromUserId);
        if (!ref) return;

        try {
          if (!ref.hasRemoteDescription) {
            ref.iceCandidateBuffer.push(data.candidate);
            return;
          }
          await ref.pc.addIceCandidate(data.candidate);
        } catch (e) {
          console.warn('[PN] addIceCandidate failed:', e);
        }
      };

      socket.on('webrtc:offer', handleOffer);
      socket.on('webrtc:answer', handleAnswer);
      socket.on('webrtc:ice', handleIce);

      return () => {
        socketRef.current = null;
        socket.off('webrtc:offer', handleOffer);
        socket.off('webrtc:answer', handleAnswer);
        socket.off('webrtc:ice', handleIce);
      };
    },
    [],
  );

  return {
    peerRefs,
    createPeerConnection,
    addLocalTracksToPC,
    cleanupPeer,
    cleanupAllPeers,
    setupPCSocketHandlers,
  };
}
