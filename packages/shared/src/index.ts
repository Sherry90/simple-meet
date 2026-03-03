export type {
  ClientToServerEvents,
  ServerToClientEvents,
} from './types/socket.types.js';
export type { Participant } from './types/room.types.js';

export { MeetErrorCode } from './errors.js';

export {
  MAX_PARTICIPANTS,
  RECOMMENDED_MAX,
  MESSAGE_MAX_LENGTH,
  DISPLAY_NAME_MIN,
  DISPLAY_NAME_MAX,
  ROOM_CODE_LENGTH,
  ROOM_CODE_CHARSET,
  ROOM_CODE_PATTERN,
  ICE_RESTART_MAX,
  VIDEO_MAX_BITRATE,
  TURN_CREDENTIAL_TTL,
  CHAT_RATE_LIMIT_MS,
  SOCKET_RECONNECT_DELAY,
  SOCKET_RECONNECT_MAX,
} from './constants.js';

export {
  roomCodeSchema,
  displayNameSchema,
  chatMessageSchema,
  joinDataSchema,
} from './validation.js';

export { generateRoomCode } from './utils.js';
