import { describe, it, expect } from 'vitest';
import {
  MeetErrorCode,
  roomCodeSchema,
  displayNameSchema,
  chatMessageSchema,
  joinDataSchema,
  MAX_PARTICIPANTS,
  ROOM_CODE_CHARSET,
  generateRoomCode,
} from '../src/index.js';

describe('MeetErrorCode', () => {
  it('enum contains all required error codes', () => {
    expect(MeetErrorCode.ROOM_FULL).toBe('ROOM_FULL');
    expect(MeetErrorCode.INVALID_ROOM_CODE).toBe('INVALID_ROOM_CODE');
    expect(MeetErrorCode.INVALID_DISPLAY_NAME).toBe('INVALID_DISPLAY_NAME');
    expect(MeetErrorCode.DUPLICATE_USER_ID).toBe('DUPLICATE_USER_ID');
    expect(MeetErrorCode.PEER_NOT_FOUND).toBe('PEER_NOT_FOUND');
    expect(MeetErrorCode.RATE_LIMITED).toBe('RATE_LIMITED');
    expect(MeetErrorCode.VALIDATION_ERROR).toBe('VALIDATION_ERROR');
    expect(MeetErrorCode.CONNECTION_FAILED).toBe('CONNECTION_FAILED');
    expect(MeetErrorCode.PERMISSION_DENIED).toBe('PERMISSION_DENIED');
  });
});

describe('Zod schemas', () => {
  it('roomCode: 6-char uppercase valid', () => {
    expect(roomCodeSchema.safeParse('ABC-D23').success).toBe(true);
  });

  it('roomCode: lowercase is invalid', () => {
    expect(roomCodeSchema.safeParse('abc-d23').success).toBe(false);
  });

  it('roomCode: 5 chars is invalid', () => {
    expect(roomCodeSchema.safeParse('AB-D2').success).toBe(false);
  });

  it('roomCode: rejects confusing chars (0, O, 1, I)', () => {
    expect(roomCodeSchema.safeParse('OAB-CD1').success).toBe(false);
    expect(roomCodeSchema.safeParse('1AB-CDO').success).toBe(false);
  });

  it('displayName: empty string is rejected', () => {
    expect(displayNameSchema.safeParse('').success).toBe(false);
  });

  it('displayName: over 50 chars is rejected', () => {
    expect(displayNameSchema.safeParse('a'.repeat(51)).success).toBe(false);
  });

  it('displayName: valid name passes', () => {
    expect(displayNameSchema.safeParse('홍길동').success).toBe(true);
  });

  it('chatMessage: over 500 chars is rejected', () => {
    expect(chatMessageSchema.safeParse('a'.repeat(501)).success).toBe(false);
  });

  it('chatMessage: empty string is rejected', () => {
    expect(chatMessageSchema.safeParse('').success).toBe(false);
  });

  it('joinData: valid data passes', () => {
    const result = joinDataSchema.safeParse({
      roomId: 'ABC-D23',
      userId: '550e8400-e29b-41d4-a716-446655440000',
      displayName: 'User1',
    });
    expect(result.success).toBe(true);
  });
});

describe('constants', () => {
  it('MAX_PARTICIPANTS equals 8', () => {
    expect(MAX_PARTICIPANTS).toBe(8);
  });
});

describe('generateRoomCode', () => {
  it('returns ABC-D23 format (3-hyphen-3, CHARSET only)', () => {
    const code = generateRoomCode();
    expect(code).toMatch(/^[A-HJ-NP-Z2-9]{3}-[A-HJ-NP-Z2-9]{3}$/);
  });

  it('only uses chars from ROOM_CODE_CHARSET', () => {
    for (let i = 0; i < 100; i++) {
      const code = generateRoomCode().replace('-', '');
      for (const ch of code) {
        expect(ROOM_CODE_CHARSET).toContain(ch);
      }
    }
  });

  it('produces unique codes across 1000 iterations', () => {
    const codes = new Set<string>();
    for (let i = 0; i < 1000; i++) {
      codes.add(generateRoomCode());
    }
    expect(codes.size).toBe(1000);
  });
});
