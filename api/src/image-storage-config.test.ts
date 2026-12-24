import { test } from 'node:test';
import assert from 'node:assert/strict';
import { imageStorageProvider, r2ImageConfiguration, validateImageStorageConfiguration } from './image-storage-config.js';
import { productionReadiness } from './production-readiness.js';
import { validateRuntimeConfiguration } from './config.js';

export const r2Fixture = {
  IMAGE_STORAGE_PROVIDER: 'r2', R2_ENDPOINT: `https://${'a'.repeat(32)}.r2.cloudflarestorage.com`, R2_BUCKET: 'raha-photos-test',
  R2_ACCESS_KEY_ID: 'b'.repeat(32), R2_SECRET_ACCESS_KEY: 'c'.repeat(64),
};
test('R2 configuration is explicit, complete, server-only and fails closed without leaking values', () => {
  assert.equal(imageStorageProvider({}), 'filesystem');
  assert.doesNotThrow(() => validateImageStorageConfiguration({}));
  assert.doesNotThrow(() => validateRuntimeConfiguration(r2Fixture));
  assert.equal(r2ImageConfiguration(r2Fixture).prefix, 'raha/images');
  for (const jurisdiction of ['eu','us','fedramp']) assert.ok(r2ImageConfiguration({ ...r2Fixture,
    R2_ENDPOINT: `https://${'a'.repeat(32)}.${jurisdiction}.r2.cloudflarestorage.com/` }));
  const privateValue = 'NeverExposeThisCredentialInAnError';
  for (const change of [
    { IMAGE_STORAGE_PROVIDER: 's3' }, { R2_ENDPOINT: '' }, { R2_ENDPOINT: `https://${privateValue}@evil.example` },
    { R2_ENDPOINT: 'http://127.0.0.1:9000' }, { R2_ENDPOINT: `${r2Fixture.R2_ENDPOINT}/bucket` },
    { R2_ENDPOINT: `${r2Fixture.R2_ENDPOINT}?secret=${privateValue}` }, { R2_BUCKET: '' }, { R2_BUCKET: '../bucket' },
    { R2_ACCESS_KEY_ID: '' }, { R2_SECRET_ACCESS_KEY: '' }, { R2_IMAGE_PREFIX: '../images' },
    { R2_IMAGE_PREFIX: '/images' }, { R2_IMAGE_PREFIX: 'images//production' }, { R2_IMAGE_PREFIX: 'images/' },
  ]) {
    assert.throws(() => validateImageStorageConfiguration({ ...r2Fixture, ...change }), error =>
      error instanceof Error && !error.message.includes(privateValue));
  }
});
test('production R2 needs no writable image volume, while filesystem mode still requires one', () => {
  const env = { ...r2Fixture, NODE_ENV: 'production', DATABASE_URL: 'postgres://raha:fixture-only@db.internal/raha_production',
    BOOKING_ACCESS_SECRET: 'fixture-private-secret-32-characters', ALLOWED_ORIGINS: 'https://raha.example',
    EMAIL_FROM: 'reservations@raha.example', SMTP_HOST: 'smtp.raha.example', EMAIL_OUTBOX_KEY: 'd'.repeat(64), EMAIL_WORKER_ENABLED: 'true' };
  assert.deepEqual(productionReadiness(env), []);
  assert.ok(productionReadiness({ ...env, R2_SECRET_ACCESS_KEY: '' }).some(issue => issue.check === 'images'));
  assert.ok(productionReadiness({ ...env, IMAGE_STORAGE_PROVIDER: 'filesystem' }).some(issue => issue.check === 'images'));
});
