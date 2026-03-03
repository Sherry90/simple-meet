import { describe, it, expect } from 'vitest';
import crypto from 'node:crypto';
import { generateTurnCredentials } from '../src/utils/turnCredentials';
import { TURN_CREDENTIAL_TTL } from '@meet/shared';

const SECRET = 'test-secret';

describe('HMAC TURN credentials', () => {
  it('username 형식: "{timestamp}:{random}" 패턴', () => {
    const cred = generateTurnCredentials(SECRET);
    expect(cred.username).toMatch(/^\d+:[0-9a-f]+$/);
  });

  it('timestamp는 현재시각 + TTL(86400) 이후', () => {
    const before = Math.floor(Date.now() / 1000) + TURN_CREDENTIAL_TTL;
    const cred = generateTurnCredentials(SECRET);
    const ts = parseInt(cred.username.split(':')[0], 10);
    // timestamp는 before와 같거나 1초 이내 차이
    expect(ts).toBeGreaterThanOrEqual(before);
    expect(ts).toBeLessThanOrEqual(before + 2);
  });

  it('credential은 username의 HMAC-SHA1(secret) base64', () => {
    const cred = generateTurnCredentials(SECRET);
    const expected = crypto
      .createHmac('sha1', SECRET)
      .update(cred.username)
      .digest('base64');
    expect(cred.credential).toBe(expected);
  });

  it('다른 secret → 다른 credential', () => {
    const cred1 = generateTurnCredentials('secret-a');
    const cred2 = generateTurnCredentials('secret-b');
    // username의 random 부분이 다르므로 credential도 다름
    expect(cred1.credential).not.toBe(cred2.credential);
  });

  it('반환값에 urls, username, credential, ttl 필드 모두 존재', () => {
    const cred = generateTurnCredentials(SECRET);
    expect(cred).toHaveProperty('urls');
    expect(cred).toHaveProperty('username');
    expect(cred).toHaveProperty('credential');
    expect(cred).toHaveProperty('ttl');
    expect(Array.isArray(cred.urls)).toBe(true);
    expect(cred.urls.some((u) => u.startsWith('stun:'))).toBe(true);
    expect(cred.urls.some((u) => u.startsWith('turn:'))).toBe(true);
    expect(cred.ttl).toBe(TURN_CREDENTIAL_TTL);
  });
});
