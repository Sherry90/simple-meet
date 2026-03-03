import { z } from 'zod';
import {
  ROOM_CODE_PATTERN,
  DISPLAY_NAME_MIN,
  DISPLAY_NAME_MAX,
  MESSAGE_MAX_LENGTH,
} from './constants.js';

export const roomCodeSchema = z
  .string()
  .regex(ROOM_CODE_PATTERN, '방 코드 형식: ABC-D23 (하이픈 포함 7자)');

export const displayNameSchema = z
  .string()
  .min(DISPLAY_NAME_MIN)
  .max(DISPLAY_NAME_MAX)
  .trim();

export const chatMessageSchema = z
  .string()
  .min(1)
  .max(MESSAGE_MAX_LENGTH)
  .trim();

export const joinDataSchema = z.object({
  roomId: roomCodeSchema,
  userId: z.string().uuid(),
  displayName: displayNameSchema,
});
