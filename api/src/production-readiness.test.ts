import { test } from 'node:test';
import assert from 'node:assert/strict';
import { productionReadiness } from './production-readiness.js';
const safe = {
  NODE_ENV: 'production', DATABASE_URL: 'postgres://raha:fixture-private-only@db.internal/raha_production',
  BOOKING_ACCESS_SECRET: 'fixture-booking-secret-only-at-least-32-characters',
  ALLOWED_ORIGINS: 'https://raha.example', IMAGE_UPLOAD_DIR: '/var/lib/raha/images',
  PUBLIC_SITE_URL: 'https://raha.example',
  EMAIL_FROM: 'reservations@raha.example', SMTP_HOST: 'smtp.raha.example',
  EMAIL_OUTBOX_KEY: 'a'.repeat(64), EMAIL_WORKER_ENABLED: 'true',
};
test('production preflight permits a safely configured dark launch without enabling payments', () => {
  assert.deepEqual(productionReadiness(safe), []);
  assert.ok(productionReadiness(safe, true).some(issue => issue.check === 'live-booking'));
});
test('WhatsApp launch needs a destination and rejects mixed live gateway configuration', () => {
  const whatsapp = { ...safe, ENABLE_WHATSAPP_RESERVATIONS: 'true', WHATSAPP_RESERVATION_NUMBER: '+966500000001' };
  assert.deepEqual(productionReadiness(whatsapp, true), []);
  assert.ok(productionReadiness({ ...whatsapp, WHATSAPP_RESERVATION_NUMBER: '' }, true).some(issue => issue.check === 'runtime'));
  assert.ok(productionReadiness({ ...whatsapp, ENABLE_LIVE_BOOKING: 'true' }, true).some(issue => issue.check === 'runtime'));
});

test('launch needs a permanent public site matching the approved origin for staff email links', () => {
  const whatsapp = { ...safe, ENABLE_WHATSAPP_RESERVATIONS: 'true', WHATSAPP_RESERVATION_NUMBER: '+966500000001' };
  for (const value of ['', 'http://raha.example', 'https://pilot.trycloudflare.com', 'https://other.example',
    'https://user:password@raha.example', 'https://raha.example/path', 'https://raha.example?token=private', 'https://raha.example#fragment']) {
    assert.ok(productionReadiness({ ...whatsapp, PUBLIC_SITE_URL: value }, true).some(issue => issue.check === 'public-site'));
  }
  assert.deepEqual(productionReadiness(whatsapp, true), []);
  assert.ok(!productionReadiness({ ...safe, PUBLIC_SITE_URL: '' }).some(issue => issue.check === 'public-site'));
});
test('preflight rejects demo settings, missing storage/email, broad proxy trust and retained bootstrap credentials', () => {
  for (const change of [
    { NODE_ENV: 'development' }, { DATABASE_URL: 'postgres://raha:private@db.internal/raha_demo' },
    { DATABASE_URL: 'malformed' }, { IMAGE_UPLOAD_DIR: '' }, { EMAIL_OUTBOX_KEY: 'invalid' },
    { SMTP_INSECURE_LOCAL: 'true' }, { EMAIL_WORKER_ENABLED: 'false' },
    { DEV_DEMO_PASSWORD_LOGIN: 'true' }, { DEV_DEMO_SEEDING: 'true' },
    { DEV_BROWSER_MOCK: 'true' }, { ADMIN_PASSWORD: 'fixture-only' },
    { DEMO_GATE_PASSWORD: 'fixture-only' }, { TRUSTED_PROXY_ADDRESSES: '0.0.0.0/0' },
    { SMTP_HOST: 'mailpit' }, { EMAIL_FROM: 'demo@example.invalid' },
  ]) assert.ok(productionReadiness({ ...safe, ...change }).length > 0, Object.keys(change).join(','));
});
test('preflight output does not expose secrets and a declared scheduler is not treated as verified delivery', () => {
  const secret = 'DoNotPrintThisPrivateFixture';
  const result = productionReadiness({ ...safe, DATABASE_URL: `postgres://user:${secret}@db.internal/raha_review`, ADMIN_PASSWORD: secret });
  assert.ok(!JSON.stringify(result).includes(secret));
  assert.deepEqual(productionReadiness({ ...safe, EMAIL_WORKER_ENABLED: 'false', EMAIL_DELIVERY_SCHEDULED: 'true' }), []);
});
