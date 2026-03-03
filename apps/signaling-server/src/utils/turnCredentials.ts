import crypto from 'node:crypto';
import { TURN_CREDENTIAL_TTL } from '@meet/shared';

export interface TurnCredential {
  urls: string[];
  username: string;
  credential: string;
  ttl: number;
}

export function generateTurnCredentials(
  secret: string,
  turnHost: string = '127.0.0.1',
  turnPort: number = 3478,
): TurnCredential {
  const ttl = TURN_CREDENTIAL_TTL;
  const timestamp = Math.floor(Date.now() / 1000) + ttl;
  const randomPart = crypto.randomBytes(4).toString('hex');
  const username = `${timestamp}:${randomPart}`;
  const credential = crypto
    .createHmac('sha1', secret)
    .update(username)
    .digest('base64');

  return {
    urls: [
      `stun:${turnHost}:${turnPort}`,
      `turn:${turnHost}:${turnPort}?transport=udp`,
      `turn:${turnHost}:${turnPort}?transport=tcp`,
    ],
    username,
    credential,
    ttl,
  };
}

export function buildIceServers(
  secret: string,
  turnHost?: string,
  turnPort?: number,
): RTCIceServer[] {
  const cred = generateTurnCredentials(secret, turnHost, turnPort);
  return [
    { urls: `stun:${turnHost || '127.0.0.1'}:${turnPort || 3478}` },
    {
      urls: cred.urls.filter((u) => u.startsWith('turn:')),
      username: cred.username,
      credential: cred.credential,
    },
  ];
}
