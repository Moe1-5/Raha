import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateRuntimeConfiguration } from './config.js';
// Configuration checks do not query a DB. Keep unit tests runnable without .env.
process.env.DATABASE_URL ??= 'postgres://unit:unit@127.0.0.1:1/unit_configuration_only';
const { validateEmailConfiguration } = await import('./notifications.js');

test('unencrypted Docker inbox requires explicit local review flags and never works in production', () => {
  const keys = ['NODE_ENV','SMTP_HOST','SMTP_PORT','EMAIL_FROM','EMAIL_OUTBOX_KEY','SMTP_INSECURE_LOCAL','DEV_LOCAL_MAILPIT','DEV_BROWSER_MOCK','MOYASAR_LIVE','SMTP_USER','SMTP_PASSWORD'];
  const before = keys.map(key => process.env[key]);
  try {
    Object.assign(process.env, { NODE_ENV: 'development', SMTP_HOST: 'mailpit', SMTP_PORT: '1025', EMAIL_FROM: 'noreply@example.invalid', EMAIL_OUTBOX_KEY: 'a'.repeat(64), SMTP_INSECURE_LOCAL: 'true', DEV_LOCAL_MAILPIT: 'true', DEV_BROWSER_MOCK: 'true', MOYASAR_LIVE: 'false' });
    delete process.env.SMTP_USER; delete process.env.SMTP_PASSWORD;
    assert.doesNotThrow(validateEmailConfiguration);
    process.env.DEV_LOCAL_MAILPIT = 'false'; assert.throws(validateEmailConfiguration);
    process.env.DEV_LOCAL_MAILPIT = 'true'; process.env.NODE_ENV = 'production'; assert.throws(validateEmailConfiguration);
    assert.throws(() => validateRuntimeConfiguration({ NODE_ENV: 'production', DEV_LOCAL_MAILPIT: 'true' }));
    process.env.NODE_ENV = 'development'; process.env.SMTP_HOST = 'smtp.example.invalid'; assert.throws(validateEmailConfiguration);
  } finally { keys.forEach((key, i) => { if (before[i] === undefined) delete process.env[key]; else process.env[key] = before[i]; }); }
});
