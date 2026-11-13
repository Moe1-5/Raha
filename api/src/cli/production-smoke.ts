import assert from 'node:assert/strict';
import { mkdtemp, rmdir, writeFile, unlink } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { buildApp } from '../app.js';
import { pool } from '../db.js';
import { databaseUrl, validateRuntimeConfiguration } from '../config.js';
import { demoPasswordLoginEnabled, demoSeedingEnabled } from '../demo-environment.js';
import { paymentMode } from '../checkout.js';
import sharp from 'sharp';

// This is a TEST runner, never a command to run on production databases.
assert.match(new URL(databaseUrl()).pathname, /^\/raha_remaining_test_[a-f0-9]+$/);
assert.equal(process.env.NODE_ENV, 'production');
validateRuntimeConfiguration();
const app = buildApp();
let directory: string | undefined;
try {
  assert.equal(demoSeedingEnabled(), false);
  assert.equal(demoPasswordLoginEnabled(), false);
  const expectedMode = process.env.ENABLE_WHATSAPP_RESERVATIONS === 'true' ? 'whatsapp' : 'unconfigured';
  assert.equal(paymentMode(), expectedMode);
  await app.ready();
  assert.equal((await app.inject('/health')).statusCode, 200);
  assert.deepEqual((await app.inject('/v1/checkout/config')).json(), { mode: expectedMode });
  for (const url of ['/v1/dev/status', '/v1/dev/checkout-sessions/:checkoutId/complete']) {
    assert.equal(app.hasRoute({ method: url.includes('checkout') ? 'POST' : 'GET', url }), false);
  }
  assert.equal((await app.inject('/v1/admin/demo')).statusCode, 404);
  assert.equal((await app.inject({ method: 'POST', url: '/v1/admin/demo/seed', payload: {} })).statusCode, 404);
  for (const url of ['/v1/admin/hotels', '/v1/admin/whatsapp-reservations', '/v1/staff/hotels', '/v1/customer/me']) {
    assert.equal((await app.inject(url)).statusCode, 401);
  }
  assert.equal((await app.inject({ url: '/v1/hotels', headers: { origin: 'https://untrusted.example.invalid' } })).statusCode, 403);
  directory = await mkdtemp(join(tmpdir(), 'raha-production-smoke-'));
  const photo = await sharp({ create: { width: 8, height: 8, channels: 3, background: '#ece3d4' } }).webp().toBuffer();
  await writeFile(join(directory, 'test.webp'), photo, { flag: 'wx' });
  await unlink(join(directory, 'test.webp'));
  console.log('Production-mode compiled smoke passed: database health, protected roles, no demo/mock routes or charging, origin checks and native WebP processing.');
} finally {
  if (directory) await rmdir(directory);
  await app.close();
  await pool.end();
}
