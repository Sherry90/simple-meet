import type { Participant } from './room.types.js';
import type { MeetErrorCode } from '../errors.js';

export interface ClientToServerEvents {
  'room:join': (data: {
    roomId: string;
    userId: string;
    displayName: string;
  }) => void;
  'room:leave': (data: { roomId: string }) => void;
  'webrtc:offer': (data: {
    roomId: string;
    targetUserId: string;
    sdp: RTCSessionDescriptionInit;
  }) => void;
  'webrtc:answer': (data: {
    roomId: string;
    targetUserId: string;
    sdp: RTCSessionDescriptionInit;
  }) => void;
  'webrtc:ice': (data: {
    roomId: string;
    targetUserId: string;
    candidate: RTCIceCandidateInit;
  }) => void;
  'media:toggle': (data: {
    roomId: string;
    kind: 'audio' | 'video' | 'screenShare';
    enabled: boolean;
  }) => void;
  'chat:message': (data: {
    roomId: string;
    content: string;
    timestamp: number;
  }) => void;
}

export interface ServerToClientEvents {
  'room:joined': (data: {
    roomId: string;
    participants: Participant[];
    you: Participant;
    iceServers: RTCIceServer[];
  }) => void;
  'room:peer-joined': (data: { participant: Participant }) => void;
  'room:peer-left': (data: { userId: string }) => void;
  'webrtc:offer': (data: {
    fromUserId: string;
    sdp: RTCSessionDescriptionInit;
  }) => void;
  'webrtc:answer': (data: {
    fromUserId: string;
    sdp: RTCSessionDescriptionInit;
  }) => void;
  'webrtc:ice': (data: {
    fromUserId: string;
    candidate: RTCIceCandidateInit;
  }) => void;
  'media:peer-toggled': (data: {
    userId: string;
    kind: 'audio' | 'video' | 'screenShare';
    enabled: boolean;
  }) => void;
  'chat:message': (data: {
    userId: string;
    displayName: string;
    content: string;
    timestamp: number;
  }) => void;
  error: (data: { code: MeetErrorCode; message: string }) => void;
}
