import { test } from 'node:test';
import assert from 'node:assert/strict';
import { hashPassword, newTotpSecret, tokenHash, totpCode, verifyPassword, verifyTotp } from './security.js';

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
});
