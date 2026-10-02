import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { consumePublicRateLimit } from './rate-limit.js';
import { pool } from './db.js';

after(async () => { await pool.end(); });

test('public rate limits count requests atomically and return a retry interval', async () => {
  const uniqueTestIp = `198.51.100.${randomUUID()}`;
  const first = await consumePublicRateLimit('support_message', uniqueTestIp, 2, 60);
  const second = await consumePublicRateLimit('support_message', uniqueTestIp, 2, 60);
  const third = await consumePublicRateLimit('support_message', uniqueTestIp, 2, 60);
  assert.equal(first.allowed, true);
  assert.equal(second.allowed, true);
  assert.equal(third.allowed, false);
  assert.ok(third.retryAfterSeconds > 0 && third.retryAfterSeconds <= 60);
});
