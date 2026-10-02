import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawnSync } from 'node:child_process';
import type { LightMyRequestResponse } from 'fastify';
import { buildApp } from './app.js';
import { pool } from './db.js';
import { hashPassword, newTotpSecret, totpCode, verifyPassword, rateLimitSubjectHash } from './security.js';

test('credential maintenance revokes sessions, protects role boundaries and serializes login', async () => {
  // Other test workers exercise delivery. This worker must not enqueue mail
  // encrypted with a different key into their shared disposable database.
  delete process.env.EMAIL_OUTBOX_KEY;
  const app = buildApp();
  const testIp = `2001:db8:${randomUUID().slice(0, 4)}::9`;
  const password = 'credential-test-original-123';
  const newPassword = 'credential-test-changed-456';
  const resetPassword = 'credential-test-reset-789';
  const adminEmail = `credentials-admin-${randomUUID()}@example.invalid`;
  const staffEmail = `credentials-staff-${randomUUID()}@example.invalid`;
  const adminSecret = newTotpSecret();
  const staffSecret = newTotpSecret();
  const request = (method: 'GET' | 'POST', url: string, payload?: unknown, token?: string) => app.inject({
    method, url, remoteAddress: testIp, payload: payload as object | undefined,
    headers: token ? { authorization: `Bearer ${token}` } : {}
  });
  const login = (email: string, pass: string, secret: string) => request('POST', '/v1/auth/login', { email, password: pass, totp: totpCode(secret) });
  try {
    const malformed = await app.inject({ method: 'POST', url: '/v1/auth/login', headers: { 'content-type': 'application/json' }, payload: '{"password":"private-malformed-input"' });
    assert.equal(malformed.statusCode, 400);
    assert.equal(malformed.json().error, 'Invalid request');
    assert.equal(malformed.body.includes('private-malformed-input'), false);
    const oversized = await app.inject({ method: 'POST', url: '/v1/auth/login', headers: { 'content-type': 'application/json' }, payload: JSON.stringify({ password: 'x'.repeat(70000) }) });
    assert.equal(oversized.statusCode, 413);
    const unsupported = await app.inject({ method: 'POST', url: '/v1/auth/login', headers: { 'content-type': 'application/pdf' }, payload: 'unsupported data' });
    assert.equal(unsupported.statusCode, 415);
    const passwordHash = await hashPassword(password);
    const admin = await pool.query<{ id: string }>("INSERT INTO users(email,password_hash,role,totp_secret) VALUES($1,$2,'admin',$3) RETURNING id", [adminEmail, passwordHash, adminSecret]);
    const staff = await pool.query<{ id: string }>("INSERT INTO users(email,password_hash,role,totp_secret) VALUES($1,$2,'hotel_staff',$3) RETURNING id", [staffEmail, passwordHash, staffSecret]);
    const adminId = admin.rows[0]!.id;
    const staffId = staff.rows[0]!.id;
    const hotel = await pool.query<{ id: string }>("INSERT INTO hotels(slug,name_ar,name_en,name_tr,city) VALUES($1,'اختبار','Credential test','Test','makkah') RETURNING id", [`credentials-${randomUUID()}`]);
    await pool.query('INSERT INTO user_hotel_assignments(user_id,hotel_id) VALUES($1,$2)', [staffId, hotel.rows[0]!.id]);
    const adminLogin = await login(adminEmail, password, adminSecret);
    const staffLogin = await login(staffEmail, password, staffSecret);
    assert.equal(adminLogin.statusCode, 200, adminLogin.body);
    assert.equal(adminLogin.headers['cache-control'], 'no-store');
    assert.equal(adminLogin.headers['x-content-type-options'], 'nosniff');
    assert.equal(staffLogin.statusCode, 200, staffLogin.body);
    const adminToken = adminLogin.json().token as string;
    const staffToken = staffLogin.json().token as string;
    const staffSecondToken = (await login(staffEmail, password, staffSecret)).json().token as string;

    const denied = await request('POST', `/v1/admin/staff/${staffId}/reset-credentials`, {}, staffToken);
    assert.equal(denied.statusCode, 403);
    const wrongCurrent = await request('POST', '/v1/auth/password', { currentPassword: 'wrong', totp: totpCode(staffSecret), newPassword }, staffToken);
    assert.equal(wrongCurrent.statusCode, 401);
    const wrongTotp = ['000000', '111111', '222222'].find(code => ![-30000, 0, 30000].some(offset => totpCode(staffSecret, Date.now() + offset) === code))!;
    assert.equal((await request('POST', '/v1/auth/password', { currentPassword: password, totp: wrongTotp, newPassword }, staffToken)).statusCode, 401);
    const changed = await request('POST', '/v1/auth/password', { currentPassword: password, totp: totpCode(staffSecret), newPassword }, staffToken);
    assert.equal(changed.statusCode, 200, changed.body);
    assert.equal(changed.headers['cache-control'], 'no-store');
    assert.equal(changed.json().reauthenticate, true);
    for (const token of [staffToken, staffSecondToken]) assert.equal((await request('GET', '/v1/auth/me', undefined, token)).statusCode, 401);
    assert.equal((await login(staffEmail, password, staffSecret)).statusCode, 401);
    const newStaffLogin = await login(staffEmail, newPassword, staffSecret);
    assert.equal(newStaffLogin.statusCode, 200, newStaffLogin.body);

    const resetBody = { adminPassword: password, adminTotp: totpCode(adminSecret), newPassword: resetPassword, resetTotp: true, note: 'Staff lost their authenticator device.' };
    assert.equal((await request('POST', `/v1/admin/staff/${staffId}/reset-credentials`, { ...resetBody, adminPassword: 'wrong' }, adminToken)).statusCode, 401);
    assert.equal((await request('POST', `/v1/admin/staff/${adminId}/reset-credentials`, resetBody, adminToken)).statusCode, 404);
    const reset = await request('POST', `/v1/admin/staff/${staffId}/reset-credentials`, resetBody, adminToken);
    assert.equal(reset.statusCode, 200, reset.body);
    assert.equal(reset.headers['cache-control'], 'no-store');
    const newSecret = reset.json().totpSecret as string;
    assert.match(newSecret, /^[A-Z2-7]{32}$/);
    assert.notEqual(newSecret, staffSecret);
    assert.equal((await request('GET', '/v1/auth/me', undefined, newStaffLogin.json().token)).statusCode, 401);
    assert.equal((await login(staffEmail, newPassword, staffSecret)).statusCode, 401);
    assert.equal((await login(staffEmail, resetPassword, newSecret)).statusCode, 200);
    assert.equal((await pool.query('SELECT 1 FROM user_hotel_assignments WHERE user_id=$1 AND hotel_id=$2', [staffId, hotel.rows[0]!.id])).rowCount, 1);
    assert.equal((await pool.query('SELECT is_active FROM users WHERE id=$1', [staffId])).rows[0].is_active, true);
    // Password-only resets must preserve both the authenticator and inactive
    // state: credential recovery must not silently reactivate an account.
    await pool.query('UPDATE users SET is_active=false WHERE id=$1', [staffId]);
    const passwordOnly = await request('POST', `/v1/admin/staff/${staffId}/reset-credentials`, { ...resetBody, resetTotp: false, adminTotp: totpCode(adminSecret) }, adminToken);
    assert.equal(passwordOnly.statusCode, 200, passwordOnly.body);
    assert.equal(passwordOnly.json().totpSecret, undefined);
    const preserved = (await pool.query('SELECT totp_secret,is_active FROM users WHERE id=$1', [staffId])).rows[0];
    assert.equal(preserved.totp_secret, newSecret);
    assert.equal(preserved.is_active, false);
    await pool.query('UPDATE users SET is_active=true WHERE id=$1', [staffId]);
    const audits = await pool.query('SELECT action,details FROM audit_events WHERE target_id=$1', [staffId]);
    assert.ok(audits.rows.some(row => row.action === 'account.password_changed'));
    assert.ok(audits.rows.some(row => row.action === 'staff.credentials_reset'));
    const auditText = JSON.stringify(audits.rows);
    for (const sensitive of [password, newPassword, resetPassword, newSecret, staffSecret]) assert.equal(auditText.includes(sensitive), false);

    // A login begun while the reset owns the row lock must validate the new
    // committed credentials, not mint a session using its stale password.
    const client = await pool.connect();
    let pendingLogin: ReturnType<typeof login> | undefined;
    try {
      await client.query('BEGIN');
      await client.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [staffId]);
      pendingLogin = login(staffEmail, resetPassword, newSecret);
      let waiting = false;
      for (let attempt = 0; attempt < 100 && !waiting; attempt++) {
        const activity = await pool.query("SELECT 1 FROM pg_stat_activity WHERE wait_event_type='Lock' AND query LIKE 'SELECT id,email,role,password_hash,totp_secret%' AND pid<>pg_backend_pid()");
        waiting = Boolean(activity.rowCount);
        if (!waiting) await new Promise(resolve => setTimeout(resolve, 20));
      }
      assert.equal(waiting, true, 'Login should wait for the credential-reset row lock');
      await client.query('UPDATE users SET password_hash=$2 WHERE id=$1', [staffId, await hashPassword(newPassword)]);
      await client.query('DELETE FROM sessions WHERE user_id=$1', [staffId]);
      await client.query('COMMIT');
      assert.equal((await pendingLogin).statusCode, 401);
    } finally {
      await client.query('ROLLBACK');
      client.release();
      if (pendingLogin) await pendingLogin;
    }

    const cliEnv = { ...process.env, ADMIN_EMAIL: adminEmail, ADMIN_PASSWORD: newPassword };
    const missingConfirmation = spawnSync(process.execPath, ['--import', 'tsx', 'src/cli/recover-admin.ts'], { env: { ...cliEnv, ADMIN_RECOVERY_CONFIRM_EMAIL: '' }, encoding: 'utf8' });
    assert.notEqual(missingConfirmation.status, 0);
    assert.equal((await request('GET', '/v1/auth/me', undefined, adminToken)).statusCode, 200);
    const recovered = spawnSync(process.execPath, ['--import', 'tsx', 'src/cli/recover-admin.ts'], { env: { ...cliEnv, ADMIN_RECOVERY_CONFIRM_EMAIL: adminEmail }, encoding: 'utf8' });
    assert.equal(recovered.status, 0, recovered.stderr);
    // Capture the one-time secret for assertion only; never log credentials.
    const recoveredSecret = recovered.stdout.match(/secret securely: ([A-Z2-7]{32})/)?.[1];
    assert.ok(recoveredSecret);
    assert.equal((await request('GET', '/v1/auth/me', undefined, adminToken)).statusCode, 401);
    const recoveredAdmin = (await pool.query('SELECT password_hash,totp_secret FROM users WHERE id=$1', [adminId])).rows[0];
    assert.equal(await verifyPassword(newPassword, recoveredAdmin.password_hash), true);
    assert.equal(recoveredAdmin.totp_secret, recoveredSecret);
    const recoveredLogin = await login(adminEmail, newPassword, recoveredSecret);
    assert.equal(recoveredLogin.statusCode, 200);
    assert.equal((await pool.query("SELECT 1 FROM audit_events WHERE target_id=$1 AND action='admin.operator_recovery'", [adminId])).rowCount, 1);
    // Limits follow the actor across IPs, not only the current network.
    await pool.query("DELETE FROM public_rate_limits WHERE scope='credential_reauth' AND subject_hash=$1", [rateLimitSubjectHash(adminId)]);
    for (let i = 0; i < 11; i++) {
      const limited: LightMyRequestResponse = await app.inject({ method: 'POST', url: '/v1/auth/password', remoteAddress: `2001:db8:${randomUUID().slice(0, 4)}::8`,
        headers: { authorization: `Bearer ${recoveredLogin.json().token as string}` },
        payload: { currentPassword: 'wrong', totp: totpCode(recoveredSecret), newPassword: resetPassword } });
      assert.equal(limited.statusCode, i < 10 ? 401 : 429);
      if (i === 10) assert.ok(Number(limited.headers['retry-after']) > 0);
    }
  } finally {
    await app.close();
    await pool.end();
  }
});
