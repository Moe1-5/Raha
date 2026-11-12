import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { pool } from './db.js';
import { databaseUrl, validateRuntimeConfiguration } from './config.js';
import { hashPassword, newTotpSecret } from './security.js';
import { demoPasswordLoginEnabled } from './demo-environment.js';
import { buildApp } from './app.js';

test('password-only team login is limited to the protected synthetic demo', async t => {
  assert.match(new URL(databaseUrl()).pathname, /^\/raha_remaining_test_[a-f0-9]+$/);
  const before = { ...process.env };
  Object.assign(process.env, {
    NODE_ENV: 'test', DEV_DEMO_PASSWORD_LOGIN: 'true', DEV_DEMO_SEEDING: 'true',
    DEV_BROWSER_MOCK: 'true', DEV_FINANCE_SIMULATION: 'true', DEV_LOCAL_MAILPIT: 'true',
    SMTP_HOST: 'mailpit', DEMO_GATE_USER: 'client', DEMO_GATE_PASSWORD: 'SyntheticGatePasswordOnly2026!',
    DEMO_GATE_EXPIRES_AT: new Date(Date.now() + 86_400_000).toISOString(),
    MOYASAR_SECRET_KEY: '', MOYASAR_PUBLISHABLE_KEY: '', MOYASAR_WEBHOOK_SECRET: '',
    MOYASAR_LIVE: 'false', ENABLE_LIVE_BOOKING: 'false',
  });
  const app = buildApp(), password = 'SyntheticDemoLoginOnly2026!', hash = await hashPassword(password);
  const post = (email: string, pass = password) => app.inject({
    method: 'POST', url: '/v1/access/login', payload: { email, password: pass },
    remoteAddress: `2001:db8:${randomBytes(2).toString('hex')}::1`,
  });
  try {
    await t.test('guard rejects production, review, remote/live/email modes and missing/expired gates', () => {
      assert.equal(demoPasswordLoginEnabled(), true);
      assert.doesNotThrow(() => validateRuntimeConfiguration(process.env));
      const url = new URL(databaseUrl()); url.pathname = '/raha_review';
      for (const change of [
        { NODE_ENV: 'production' }, { DATABASE_URL: url.href },
        { DATABASE_URL: 'postgres://unused@external.example/raha_demo' },
        { DEV_DEMO_SEEDING: 'false' }, { DEV_BROWSER_MOCK: 'false' },
        { MOYASAR_SECRET_KEY: 'configured' }, { SMTP_HOST: 'smtp.example.com' },
        { DEMO_GATE_PASSWORD: '' }, { DEMO_GATE_EXPIRES_AT: '2020-01-01T00:00:00Z' },
      ]) {
        const env = { ...process.env, ...change };
        assert.equal(demoPasswordLoginEnabled(env), false);
        assert.throws(() => validateRuntimeConfiguration(env), /Password-only demo login/);
      }
    });
    for (const role of ['admin', 'hotel_staff'] as const) {
      await t.test(`${role} uses verified password, normal session/permissions, and audit without a code`, async () => {
        const email = `demo-login-${role}-${randomUUID()}@example.invalid`;
        const user = (await pool.query('INSERT INTO users(email,password_hash,role,totp_secret) VALUES($1,$2,$3,$4) RETURNING id', [email, hash, role, newTotpSecret()])).rows[0];
        assert.equal((await post(email, 'wrong')).statusCode, 401);
        const response = await post(email);
        assert.equal(response.statusCode, 200, response.body);
        const result = response.json();
        assert.equal(result.verificationRequired, false);
        assert.equal(result.challengeToken, undefined);
        assert.equal(result.user.role, role);
        assert.ok(result.token);
        const headers = { authorization: `Bearer ${result.token}` };
        assert.equal((await app.inject({ url: '/v1/auth/me', headers })).statusCode, 200);
        assert.equal((await app.inject({ url: '/v1/admin/demo', headers })).statusCode, role === 'admin' ? 200 : 403);
        assert.equal((await pool.query("SELECT id FROM audit_events WHERE actor_user_id=$1 AND action='demo.password_login'", [user.id])).rowCount, 1);
        await pool.query('UPDATE users SET is_active=false WHERE id=$1', [user.id]);
        assert.equal((await post(email)).statusCode, 401);
        assert.equal((await app.inject({ url: '/v1/auth/me', headers })).statusCode, 401);
      });
    }
    await t.test('flag off, expired gate and original review still require second-factor verification', async () => {
      const email = `demo-login-closed-${randomUUID()}@example.invalid`;
      await pool.query("INSERT INTO users(email,password_hash,role,totp_secret) VALUES($1,$2,'admin',$3)", [email, hash, newTotpSecret()]);
      const original = { ...process.env };
      for (const change of [{ DEV_DEMO_PASSWORD_LOGIN: 'false' }, { DEMO_GATE_EXPIRES_AT: '2020-01-01T00:00:00Z' }, { NODE_ENV: 'development' }]) {
        Object.assign(process.env, original, change);
        const response = await post(email);
        assert.equal(response.statusCode, 200, response.body);
        assert.equal(response.json().verificationRequired, true);
        assert.equal(response.json().token, undefined);
      }
      Object.assign(process.env, original);
    });
  } finally {
    await app.close(); await pool.end();
    for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key];
    Object.assign(process.env, before);
  }
});
