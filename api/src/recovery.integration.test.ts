import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { createServer } from 'node:net';
import { buildApp } from './app.js';
import { pool } from './db.js';
import { createHold } from './inventory.js';
import { createCheckout, mockCheckoutPayment, checkoutStatus } from './checkout.js';
import { deliverPendingEmails, queueEmail, sendSmtpEmail, validateEmailConfiguration, type DeliveryEmail } from './notifications.js';
import { tokenHash, hashPassword, newTotpSecret, totpCode } from './security.js';
import { changeAccountPassword } from './account-credentials.js';
import { databaseUrl, isProduction } from './config.js';

test('encrypted email delivery, retries and single-use booking recovery', async () => {
  assert.ok(!isProduction && /^\/raha_(?:remaining_test_[a-f0-9]+|test)$/.test(new URL(databaseUrl()).pathname), 'Dedicated disposable test database required');
  process.env.BOOKING_ACCESS_SECRET = 'recovery-integration-secret-with-at-least-32-characters';
  process.env.EMAIL_OUTBOX_KEY = randomBytes(32).toString('hex');
  process.env.EMAIL_FROM = 'raha@example.invalid';
  process.env.SMTP_HOST = '127.0.0.1';
  process.env.SMTP_INSECURE_LOCAL = 'true';
  process.env.DEV_BROWSER_MOCK = 'true';
  const app = buildApp();
  const inbox: DeliveryEmail[] = [];
  const testIp = () => `2001:db8:${randomBytes(12).toString('hex').match(/.{4}/g)!.join(':')}`;
  const requestIp = testIp(); const throttleIp = testIp(); const verifyIp = testIp();
  const capture = async (email: DeliveryEmail) => { inbox.push(email); };
  // Serial suites share this disposable DB but use different encryption keys.
  // Defer other fixtures' queued messages, without deleting or rewriting them.
  const previousMail = (await pool.query<{ id: string; available_at: Date }>("SELECT id,available_at FROM email_outbox WHERE state='pending'")).rows;
  const previousIds = previousMail.map(row => row.id);
  await pool.query("UPDATE email_outbox SET available_at=now()+interval '1 day' WHERE id=ANY($1::uuid[])", [previousIds]);
  try {
    const hotelId = (await pool.query<{ id: string }>(`INSERT INTO hotels (slug,name_ar,name_en,name_tr,city,is_active)
      VALUES ($1,'فندق تجريبي','Email Test Hotel','Test Otel','madinah',true) RETURNING id`, [`email-${randomUUID()}`])).rows[0]!.id;
    const roomTypeId = (await pool.query<{ id: string }>(`INSERT INTO room_types (hotel_id,name_ar,name_en,name_tr,max_guests,is_active)
      VALUES ($1,'غرفة','Double','Çift',2,true) RETURNING id`, [hotelId])).rows[0]!.id;
    const checkIn = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    const checkOut = new Date(Date.now() + 11 * 86_400_000).toISOString().slice(0, 10);
    await pool.query('INSERT INTO inventory_days (room_type_id,stay_date,allotment,price_halalas) VALUES ($1,$2,3,10000)', [roomTypeId, checkIn]);
    const hold = await createHold({ roomTypeId, checkIn, checkOut, rooms: 1, guests: 2, idempotencyKey: randomUUID() });
    const checkout = await createCheckout({ holdId: hold.id, guestName: 'Recovery Guest', guestEmail: 'guest@example.invalid', guestPhone: '+966500000000', idempotencyKey: randomUUID() });
    const paid = await mockCheckoutPayment(checkout.id, checkout.clientToken);
    const bookingId = paid.bookingId;
    await mockCheckoutPayment(checkout.id, checkout.clientToken);
    assert.equal((await pool.query('SELECT id FROM email_outbox WHERE deduplication_key=$1', [`booking_confirmation:${bookingId}`])).rowCount, 1);
    const encrypted = (await pool.query<{ encrypted_payload: string }>('SELECT encrypted_payload FROM email_outbox WHERE deduplication_key=$1', [`booking_confirmation:${bookingId}`])).rows[0]!.encrypted_payload;
    assert.ok(!encrypted.includes('Recovery Guest'));
    assert.deepEqual(await deliverPendingEmails(async () => { throw new Error('simulated SMTP failure'); }), { sent: 0, failed: 1 });
    await pool.query("UPDATE email_outbox SET available_at=now() WHERE state='pending' AND NOT(id=ANY($1::uuid[]))", [previousIds]);
    assert.equal((await deliverPendingEmails(capture)).sent, 1);
    assert.ok(inbox[0]!.text.includes(bookingId));
    assert.equal((await pool.query('SELECT encrypted_payload FROM email_outbox WHERE state=\'sent\'')).rows[0]!.encrypted_payload, null);

    const request = async (id = bookingId, email = 'GUEST@example.invalid', remoteAddress = requestIp) => app.inject({
      method: 'POST', url: '/v1/booking-access/requests', remoteAddress, payload: { bookingId: id, email }
    });
    const valid = await request();
    const unknown = await request(randomUUID());
    assert.equal(valid.statusCode, 202, valid.body);
    assert.equal(unknown.statusCode, 202, unknown.body);
    assert.equal(valid.json().message, unknown.json().message);
    assert.equal(valid.json().code, undefined);
    await deliverPendingEmails(capture);
    const getCode = () => inbox.at(-1)!.text.match(/\n(\d{8})\n/)![1]!;
    const code = getCode();
    const verify = (id: string, value: string) => app.inject({ method: 'POST', url: '/v1/booking-access/verify', remoteAddress: verifyIp, payload: { recoveryId: id, code: value } });
    const wrong = code === '00000000' ? '11111111' : '00000000';
    assert.equal((await verify(valid.json().recoveryId, wrong)).statusCode, 400);
    const concurrent = await Promise.all([verify(valid.json().recoveryId, code), verify(valid.json().recoveryId, code)]);
    assert.deepEqual(concurrent.map(r => r.statusCode).sort(), [200, 400]);
    const recovered = concurrent.find(r => r.statusCode === 200)!.json();
    const current = { authorization: `Bearer ${recovered.accessToken as string}` };
    assert.equal((await app.inject({ method: 'GET', url: `/v1/bookings/${bookingId}`, headers: current })).statusCode, 200);
    assert.equal((await app.inject({ method: 'GET', url: `/v1/bookings/${bookingId}`, headers: { authorization: `Bearer ${paid.accessToken as string}` } })).statusCode, 404);
    const oldCheckout = await checkoutStatus(checkout.id, checkout.clientToken);
    assert.equal(oldCheckout.accessToken, undefined);
    assert.equal(oldCheckout.accessRecoveryRequired, true);
    assert.equal((await mockCheckoutPayment(checkout.id, checkout.clientToken)).accessToken, undefined);
    assert.equal((await verify(valid.json().recoveryId, code)).statusCode, 400);

    const exhausted = await request();
    await deliverPendingEmails(capture);
    const exhaustedCode = getCode();
    for (let i = 0; i < 5; i++) assert.equal((await verify(exhausted.json().recoveryId, exhaustedCode === '00000000' ? '11111111' : '00000000')).statusCode, 400);
    assert.equal((await verify(exhausted.json().recoveryId, exhaustedCode)).statusCode, 400);
    const expired = await request();
    await pool.query("UPDATE booking_access_recoveries SET expires_at=now()-interval '1 second' WHERE id=$1", [expired.json().recoveryId]);
    assert.equal((await verify(expired.json().recoveryId, '00000000')).statusCode, 400);
    await pool.query("UPDATE email_outbox SET expires_at=now()-interval '1 second' WHERE deduplication_key=$1", [`recovery:${expired.json().recoveryId}`]);
    await deliverPendingEmails(capture);
    const expiredNotice = (await pool.query('SELECT state,encrypted_payload FROM email_outbox WHERE deduplication_key=$1', [`recovery:${expired.json().recoveryId}`])).rows[0]!;
    assert.equal(expiredNotice.state, 'failed');
    assert.equal(expiredNotice.encrypted_payload, null);
    for (let i = 0; i < 5; i++) assert.equal((await request(randomUUID(), 'guest@example.invalid', throttleIp)).statusCode, 202);
    const throttled = await request(randomUUID(), 'guest@example.invalid', throttleIp);
    assert.equal(throttled.statusCode, 429);
    assert.ok(Number(throttled.headers['retry-after']) > 0);

    const adminToken = randomBytes(32).toString('base64url');
    const adminId = (await pool.query<{ id: string }>(`INSERT INTO users (email,password_hash,role,totp_secret)
      VALUES ($1,'unused-test-hash','admin','unused-test-secret') RETURNING id`, [`notification-admin-${randomUUID()}@example.invalid`])).rows[0]!.id;
    await pool.query("INSERT INTO sessions (user_id,token_hash,expires_at) VALUES ($1,$2,now()+interval '1 hour')", [adminId, tokenHash(adminToken)]);
    const admin = { authorization: `Bearer ${adminToken}` };
    const support = await app.inject({ method: 'POST', url: `/v1/bookings/${bookingId}/support`, headers: current, remoteAddress: requestIp, payload: { message: 'Please help with my booking.' } });
    const reply = await app.inject({ method: 'POST', url: `/v1/admin/support/${support.json().threadId}/replies`, headers: admin, payload: { message: 'Your request is being reviewed.' } });
    assert.equal(reply.statusCode, 201, reply.body);
    await deliverPendingEmails(capture);
    assert.ok(inbox.at(-1)!.subject.includes('Support update'));
    const listing = await app.inject({ method: 'GET', url: '/v1/admin/notifications', headers: admin });
    assert.equal(listing.statusCode, 200);
    assert.equal(listing.json().notifications[0].encrypted_payload, undefined);
    assert.equal((await app.inject({ method: 'GET', url: '/v1/admin/notifications', headers: current })).statusCode, 401);

    const retryKey = `retry:${randomUUID()}`;
    await queueEmail(pool, { kind: 'support_reply', key: retryKey, recipient: 'guest@example.invalid', subject: 'Retry test', text: 'Test message' });
    for (let i = 0; i < 6; i++) {
      await deliverPendingEmails(async () => { throw new Error('private provider error should not be logged'); });
      await pool.query("UPDATE email_outbox SET available_at=now() WHERE state='pending' AND NOT(id=ANY($1::uuid[]))", [previousIds]);
    }
    const failed = (await pool.query<{ id: string }>("SELECT id FROM email_outbox WHERE state='failed' AND last_error_code='DELIVERY_FAILED' AND deduplication_key=$1", [retryKey])).rows[0]!;
    assert.ok(failed);
    const retry = await app.inject({ method: 'POST', url: `/v1/admin/notifications/${failed.id}/retry`, headers: admin });
    assert.equal(retry.statusCode, 200, retry.body);
    const before = inbox.length;
    await Promise.all([deliverPendingEmails(capture), deliverPendingEmails(capture)]);
    assert.equal(inbox.length - before, 1);

    // Actual Nodemailer SMTP exchange with a loopback-only test inbox.
    let wireMessage = '';
    const smtp = createServer(socket => {
      socket.setEncoding('utf8');
      socket.write('220 local-test SMTP ready\r\n');
      let buffered = ''; let data = false;
      socket.on('data', chunk => {
        buffered += chunk;
        while (buffered.includes('\r\n')) {
          const end = buffered.indexOf('\r\n'); const line = buffered.slice(0, end); buffered = buffered.slice(end + 2);
          if (data) {
            if (line === '.') { data = false; socket.write('250 accepted\r\n'); } else wireMessage += `${line}\r\n`;
          } else if (line.startsWith('EHLO') || line.startsWith('HELO')) socket.write('250 local-test\r\n');
          else if (line === 'DATA') { data = true; socket.write('354 send message\r\n'); }
          else if (line === 'QUIT') socket.end('221 goodbye\r\n');
          else socket.write('250 ok\r\n');
        }
      });
    });
    await new Promise<void>(resolve => smtp.listen(0, '127.0.0.1', resolve));
    const address = smtp.address(); assert.ok(address && typeof address !== 'string');
    process.env.SMTP_PORT = String(address.port);
    try {
      await sendSmtpEmail({ id: randomUUID(), recipient: 'guest@example.invalid', subject: 'SMTP test', text: 'Local SMTP delivery verified.' });
      assert.ok(wireMessage.includes('Local SMTP delivery verified.'));
    } finally { await new Promise<void>((resolve, reject) => smtp.close(error => error ? reject(error) : resolve())); }
    const originalEnvironment = process.env.NODE_ENV;
    process.env.NODE_ENV = 'production';
    try { assert.throws(validateEmailConfiguration, /Unencrypted SMTP/); }
    finally {
      if (originalEnvironment === undefined) delete process.env.NODE_ENV;
      else process.env.NODE_ENV = originalEnvironment;
    }
    const credentialPassword = 'email-security-original-password';
    const changedPassword = 'email-security-updated-password';
    const credentialSecret = newTotpSecret();
    const credentialUser = (await pool.query<{ id: string }>("INSERT INTO users(email,password_hash,role,totp_secret) VALUES($1,$2,'hotel_staff',$3) RETURNING id",
      [`security-email-${randomUUID()}@example.invalid`, await hashPassword(credentialPassword), credentialSecret])).rows[0]!.id;
    await changeAccountPassword(credentialUser, credentialPassword, totpCode(credentialSecret), changedPassword);
    const securityMail = (await pool.query("SELECT encrypted_payload FROM email_outbox WHERE kind='account_security' AND state='pending'")).rows[0];
    assert.ok(securityMail.encrypted_payload);
    await deliverPendingEmails(capture);
    assert.ok(inbox.at(-1)!.subject.includes('Account security update'));
    for (const secret of [credentialPassword, changedPassword, credentialSecret]) assert.equal(inbox.at(-1)!.text.includes(secret), false);
  } finally {
    for (const row of previousMail) await pool.query('UPDATE email_outbox SET available_at=$2 WHERE id=$1', [row.id, row.available_at]);
    await app.close(); await pool.end();
  }
});
