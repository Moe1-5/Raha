import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, newTotpSecret, rateLimitSubjectHash, tokenHash, totpCode, verifyPassword, verifyTotp } from './security.js';

test('password hashes are salted and verifiable', async () => {
  const first = await hashPassword('a strong sample password');
  const second = await hashPassword('a strong sample password');
  assert.notEqual(first, second);
  assert.equal(await verifyPassword('a strong sample password', first), true);
  assert.equal(await verifyPassword('wrong', first), false);
});

test('TOTP accepts current window and rejects malformed codes', () => {
  const secret = newTotpSecret();
  const at = 1_800_000_000_000;
  const code = totpCode(secret, at);
  assert.equal(verifyTotp(secret, code, at), true);
  assert.equal(verifyTotp(secret, code, at + 30_000), true);
  assert.equal(verifyTotp(secret, '12345x', at), false);
  assert.equal(tokenHash('same'), tokenHash('same'));
  assert.equal(rateLimitSubjectHash('same'), rateLimitSubjectHash('same'));
  assert.notEqual(rateLimitSubjectHash('same'), rateLimitSubjectHash('different'));
});

test('production rate-limit hashes require the private booking secret', () => {
  const previousSecret = process.env.BOOKING_ACCESS_SECRET;
  const previousMode = process.env.NODE_ENV;
  delete process.env.BOOKING_ACCESS_SECRET;
  process.env.NODE_ENV = 'production';
  try {
    assert.throws(() => rateLimitSubjectHash('203.0.113.8'), /BOOKING_ACCESS_SECRET/);
    process.env.BOOKING_ACCESS_SECRET = 'a-test-only-secret-with-at-least-32-characters';
    assert.doesNotThrow(() => rateLimitSubjectHash('203.0.113.8'));
  } finally {
    if (previousSecret === undefined) delete process.env.BOOKING_ACCESS_SECRET;
    else process.env.BOOKING_ACCESS_SECRET = previousSecret;
    if (previousMode === undefined) delete process.env.NODE_ENV;
    else process.env.NODE_ENV = previousMode;
  }
});
