import { test } from 'node:test';
import assert from 'node:assert/strict';
import { validateRuntimeConfiguration } from './config.js';
import nodemailer, { type SendMailOptions } from 'nodemailer';
// Configuration checks do not query a DB. Keep unit tests runnable without .env.
process.env.DATABASE_URL ??= 'postgres://unit:unit@127.0.0.1:1/unit_configuration_only';
const { validateEmailConfiguration, sendSmtpEmail } = await import('./notifications.js');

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

test('SMTP delivery includes both the formatted HTML and readable plain text', async context => {
  const keys = ['SMTP_HOST','SMTP_PORT','EMAIL_FROM','EMAIL_OUTBOX_KEY','SMTP_INSECURE_LOCAL','SMTP_USER','SMTP_PASSWORD'];
  const before = keys.map(key => process.env[key]);
  const sent: SendMailOptions[] = [];
  let closed = 0;
  const transport = context.mock.method(nodemailer, 'createTransport', () => ({
    sendMail: async (message: SendMailOptions) => { sent.push(message); return { accepted: ['guest@example.invalid'], rejected: [] }; },
    close: () => { closed++; },
  }) as unknown as ReturnType<typeof nodemailer.createTransport>);
  try {
    Object.assign(process.env, { SMTP_HOST: 'smtp.example.invalid', SMTP_PORT: '465', EMAIL_FROM: 'sender@example.invalid', EMAIL_OUTBOX_KEY: 'a'.repeat(64), SMTP_INSECURE_LOCAL: 'false' });
    delete process.env.SMTP_USER; delete process.env.SMTP_PASSWORD;
    await sendSmtpEmail({ id: 'template-test', recipient: 'guest@example.invalid', subject: 'Booking confirmed', text: 'Reference: example', html: '<html><body>Formatted booking</body></html>' });
    await sendSmtpEmail({ id: 'legacy-test', recipient: 'guest@example.invalid', subject: 'Security update', text: 'Your code\n123456\n<script>unsafe</script>' });
    const formatted = sent[0], legacy = sent[1];
    assert.ok(formatted && legacy);
    assert.equal(formatted.text, 'Reference: example');
    assert.equal(formatted.html, '<html><body>Formatted booking</body></html>');
    assert.ok(String(legacy.html).includes('123456<br>'));
    assert.ok(!String(legacy.html).includes('<script>'));
    assert.equal(closed, 2);
  } finally {
    transport.mock.restore();
    keys.forEach((key, i) => { if (before[i] === undefined) delete process.env[key]; else process.env[key] = before[i]; });
  }
});
