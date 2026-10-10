import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { buildApp } from './app.js';
import { pool } from './db.js';
import { databaseUrl, isProduction } from './config.js';
import { hashPassword, tokenHash, verifyPassword } from './security.js';
import { deliverPendingEmails, type DeliveryEmail } from './notifications.js';

test('customer profiles and password recovery preserve ownership, MFA isolation, attempt limits and session revocation', async () => {
  assert.ok(!isProduction && /^\/raha_remaining_test_[a-f0-9]+$/.test(new URL(databaseUrl()).pathname), 'Dedicated disposable remaining-work test database required');
  process.env.BOOKING_ACCESS_SECRET = 'customer-security-test-secret-at-least-32-characters';
  process.env.EMAIL_OUTBOX_KEY = randomBytes(32).toString('hex');
  process.env.EMAIL_FROM = 'noreply@example.invalid'; process.env.SMTP_HOST = '127.0.0.1'; process.env.SMTP_INSECURE_LOCAL = 'true';
  const app = buildApp(), inbox: DeliveryEmail[] = [], password = 'OriginalCustomerTestPassword!';
  const email = `profile-${randomUUID()}@example.invalid`, emailOther = `other-${randomUUID()}@example.invalid`;
  const headers = (token: string) => ({ authorization: `Bearer ${token}` });
  const post = (url: string, payload: object) => app.inject({ method: 'POST', url, payload, remoteAddress: `2001:db8:${randomBytes(2).toString('hex')}::1` });
  async function deliveredCode(key: string) {
    await deliverPendingEmails(async value => { inbox.push(value); }, 50);
    const outbox = (await pool.query('SELECT id FROM email_outbox WHERE deduplication_key=$1', [key])).rows[0];
    const message = inbox.find(value => value.id === outbox?.id);
    assert.ok(message, 'Expected eligible encrypted email to be delivered to injected test transport');
    return message.text.match(/\n(\d{8})\n/)![1]!;
  }
  try {
    const registered = await post('/v1/access/register', { email, password, fullName: 'Account Holder', phone: '+966551234567' });
    assert.equal(registered.statusCode, 202, registered.body);
    const code = await deliveredCode(`customer-access:${registered.json().challengeId}`);
    const verified = await post('/v1/customer-access/verify', { challengeId: registered.json().challengeId, code });
    assert.equal(verified.statusCode, 200, verified.body);
    const token = verified.json().token, customerId = verified.json().customer.id;
    const me = await app.inject({ url: '/v1/customer/me', headers: headers(token) });
    assert.equal(me.json().customer.fullName, 'Account Holder'); assert.equal(me.json().customer.phone, '+966551234567');
    assert.equal(me.json().customer.password_hash, undefined);
    const otherId = (await pool.query('INSERT INTO customer_accounts(email,password_hash) VALUES($1,$2) RETURNING id', [emailOther, await hashPassword(password)])).rows[0].id;
    assert.equal((await app.inject({ method: 'PATCH', url: '/v1/customer/me', headers: headers(token), payload: { fullName: 'Updated Holder', phone: '+966555555555', id: otherId } })).statusCode, 400);
    assert.equal((await app.inject({ method: 'PATCH', url: '/v1/customer/me', headers: headers(token), payload: { fullName: 'Updated Holder', phone: '+966555555555' } })).statusCode, 200);
    assert.equal((await pool.query('SELECT full_name FROM customer_accounts WHERE id=$1', [otherId])).rows[0].full_name, null);
    const secondSession = await post('/v1/access/login', { email, password });
    const reset = await post('/v1/access/password-reset', { email });
    assert.equal(reset.statusCode, 202);
    const resetCode = await deliveredCode(`customer-password-reset:${reset.json().challengeId}`);
    const newPassword = 'UpdatedCustomerTestPassword!';
    const change = await post('/v1/access/password-reset/verify', { challengeId: reset.json().challengeId, code: resetCode, password: newPassword });
    assert.equal(change.statusCode, 200, change.body); assert.equal(change.json().token, undefined);
    for (const oldToken of [token, secondSession.json().token]) assert.equal((await app.inject({ url: '/v1/customer/me', headers: headers(oldToken) })).statusCode, 401);
    assert.equal((await post('/v1/access/password-reset/verify', { challengeId: reset.json().challengeId, code: resetCode, password })).statusCode, 400);
    assert.equal((await post('/v1/access/login', { email, password })).statusCode, 401);
    const updatedLogin = await post('/v1/access/login', { email, password: newPassword });
    assert.equal(updatedLogin.statusCode, 200);
    assert.equal(await verifyPassword(newPassword, (await pool.query('SELECT password_hash FROM customer_accounts WHERE id=$1', [customerId])).rows[0].password_hash), true);

    const locked = await post('/v1/access/password-reset', { email: emailOther });
    const lockedCode = await deliveredCode(`customer-password-reset:${locked.json().challengeId}`);
    const wrong = lockedCode === '00000000' ? '11111111' : '00000000';
    for (let i=0; i<5; i++) assert.equal((await post('/v1/access/password-reset/verify', { challengeId: locked.json().challengeId, code: wrong, password: newPassword })).statusCode, 400);
    assert.equal((await pool.query('SELECT attempts FROM customer_password_resets WHERE id=$1', [locked.json().challengeId])).rows[0].attempts, 5);
    assert.equal((await post('/v1/access/password-reset/verify', { challengeId: locked.json().challengeId, code: lockedCode, password: newPassword })).statusCode, 400);
    const expired = await post('/v1/access/password-reset', { email: emailOther });
    const expiredCode = await deliveredCode(`customer-password-reset:${expired.json().challengeId}`);
    await pool.query("UPDATE customer_password_resets SET expires_at=now()-interval '1 minute' WHERE id=$1", [expired.json().challengeId]);
    assert.equal((await post('/v1/access/password-reset/verify', { challengeId: expired.json().challengeId, code: expiredCode, password: newPassword })).statusCode, 400);

    const teamEmail = `reserved-${randomUUID()}@example.invalid`;
    const adminId = (await pool.query("INSERT INTO users(email,password_hash,totp_secret,role) VALUES($1,$2,'unused','admin') RETURNING id", [teamEmail, await hashPassword(password)])).rows[0].id;
    const outboxCount = (await pool.query('SELECT count(*) FROM email_outbox')).rows[0].count;
    for (const hiddenEmail of [teamEmail, `unknown-${randomUUID()}@example.invalid`]) {
      const result = await post('/v1/access/password-reset', { email: hiddenEmail });
      assert.equal(result.statusCode, 202); assert.deepEqual(Object.keys(result.json()).sort(), ['challengeId', 'message']);
      assert.equal((await pool.query('SELECT count(*) FROM customer_password_resets WHERE id=$1', [result.json().challengeId])).rows[0].count, '0');
    }
    assert.equal((await pool.query('SELECT count(*) FROM email_outbox')).rows[0].count, outboxCount);
    const adminToken = randomBytes(32).toString('base64url');
    await pool.query("INSERT INTO sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 hour')", [adminId, tokenHash(adminToken)]);
    const search = await app.inject({ url: '/v1/admin/customers?search=Updated%20Holder', headers: headers(adminToken) });
    assert.equal(search.json().customers[0].id, customerId); assert.equal(search.json().customers[0].contactSource, 'profile');
    const pending = await post('/v1/access/password-reset', { email });
    const pendingCode = await deliveredCode(`customer-password-reset:${pending.json().challengeId}`);
    assert.equal((await app.inject({ method: 'POST', url: '/v1/customer/password', headers: headers(updatedLogin.json().token), payload: { currentPassword: newPassword, newPassword: password } })).statusCode, 200);
    assert.equal((await post('/v1/access/password-reset/verify', { challengeId: pending.json().challengeId, code: pendingCode, password: newPassword })).statusCode, 400);
    assert.equal((await app.inject({ url: '/v1/customer/me', headers: headers(updatedLogin.json().token) })).statusCode, 401);
  } finally { await app.close(); await pool.end(); }
});
