import { ROOM_CODE_LENGTH, ROOM_CODE_CHARSET } from './constants.js';

export function generateRoomCode(): string {
  const arr = new Uint8Array(ROOM_CODE_LENGTH);
  crypto.getRandomValues(arr);
  const chars = Array.from(
    arr,
    (b) => ROOM_CODE_CHARSET[b % ROOM_CODE_CHARSET.length],
  ).join('');
  return `${chars.slice(0, 3)}-${chars.slice(3)}`;
}
