import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { buildApp } from './app.js';
import { pool } from './db.js';
import { databaseUrl, isProduction } from './config.js';
import { tokenHash } from './security.js';
import { createHold } from './inventory.js';
import { createCheckout, mockCheckoutPayment } from './checkout.js';
import { queueBookingNotice } from './notifications.js';
import { sharedLoginLimit } from './login-limits.js';

test('admin contact search, notification context, revocation and role-specific login limits', async () => {
  assert.ok(!isProduction && /^\/raha_(?:admin_review|remaining)_test_[a-f0-9]+$/.test(new URL(databaseUrl()).pathname), 'Use a dedicated disposable admin review test database');
  process.env.BOOKING_ACCESS_SECRET = 'admin-review-test-secret-at-least-32-characters';
  process.env.EMAIL_OUTBOX_KEY = randomBytes(32).toString('hex');
  process.env.DEV_BROWSER_MOCK = 'true';
  const app = buildApp();
  const headers = (token: string) => ({ authorization: `Bearer ${token}` });
  async function user(role: 'admin' | 'hotel_staff') {
    const email = `${role}-${randomUUID()}@example.invalid`;
    const { rows } = await pool.query<{ id: string }>("INSERT INTO users(email,password_hash,totp_secret,role) VALUES($1,'unused','unused',$2) RETURNING id", [email, role]);
    const token = randomBytes(32).toString('base64url');
    await pool.query("INSERT INTO sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 hour')", [rows[0]!.id, tokenHash(token)]);
    return { id: rows[0]!.id, email, token };
  }
  try {
    const admin = await user('admin'), staff = await user('hotel_staff');
    assert.equal((await app.inject({ url: '/v1/admin/customers', headers: headers(staff.token) })).statusCode, 403);
    assert.equal((await app.inject({ url: '/v1/admin/notifications', headers: headers(staff.token) })).statusCode, 403);
    assert.equal((await app.inject({ url: '/v1/admin/staff' })).statusCode, 401);
    const patch = await app.inject({ method: 'PATCH', url: `/v1/admin/staff/${staff.id}`, headers: headers(admin.token), payload: { fullName: 'Review Staff Search', phone: '+966551234567' } });
    assert.equal(patch.statusCode, 200, patch.body);
    assert.equal((await app.inject({ url: '/v1/auth/me', headers: headers(staff.token) })).statusCode, 200, 'Editing contact details must retain the existing session');
    for (const term of ['staff search', '551234', staff.email, staff.id]) {
      const result = await app.inject({ url: `/v1/admin/staff?search=${encodeURIComponent(term)}`, headers: headers(admin.token) });
      assert.equal(result.statusCode, 200, result.body);
      assert.ok(result.json().staff.some((item: { id: string }) => item.id === staff.id));
      assert.equal(result.json().staff[0].password_hash, undefined);
      assert.equal(result.json().staff[0].totp_secret, undefined);
    }
    assert.equal((await app.inject({ url: '/v1/admin/staff?search=%27%20OR%201%3D1%20--', headers: headers(admin.token) })).json().staff.length, 0);
    assert.equal((await app.inject({ method: 'PATCH', url: `/v1/admin/staff/${staff.id}`, headers: headers(admin.token), payload: { role: 'admin' } })).statusCode, 400);

    const email = `customer-${randomUUID()}@example.invalid`;
    const customerId = (await pool.query<{ id: string }>('INSERT INTO customer_accounts(email) VALUES($1) RETURNING id', [email])).rows[0]!.id;
    const otherId = (await pool.query<{ id: string }>('INSERT INTO customer_accounts(email) VALUES($1) RETURNING id', [`empty-${randomUUID()}@example.invalid`])).rows[0]!.id;
    const hotelId = (await pool.query<{ id: string }>("INSERT INTO hotels(slug,name_ar,name_en,name_tr,city,is_active) VALUES($1,'فندق المراجعة','Review Hotel','Review Hotel','makkah',true) RETURNING id", [`review-${randomUUID()}`])).rows[0]!.id;
    const roomId = (await pool.query<{ id: string }>("INSERT INTO room_types(hotel_id,name_ar,name_en,name_tr,max_guests,is_active) VALUES($1,'مزدوجة','Double','Double',2,true) RETURNING id", [hotelId])).rows[0]!.id;
    const day = (offset: number) => new Date(Date.now() + offset * 86400000).toISOString().slice(0, 10);
    await pool.query('INSERT INTO inventory_days(room_type_id,stay_date,allotment,price_halalas) VALUES($1,$2,10,10000)', [roomId, day(30)]);
    async function booking(linked: boolean, guestName: string, guestEmail = email) {
      const hold = await createHold({ roomTypeId: roomId, checkIn: day(30), checkOut: day(31), rooms: 1, guests: 2, idempotencyKey: randomUUID() });
      const checkout = await createCheckout({ holdId: hold.id, guestName, guestEmail, guestPhone: '+966509876543', idempotencyKey: randomUUID(), ...(linked ? { customerId } : {}) });
      return mockCheckoutPayment(checkout.id, checkout.clientToken);
    }
    const paid = await booking(true, 'Linked Customer Name');
    await booking(false, 'Unclaimed Guest Secret', email);
    await booking(false, 'Unclaimed Empty Account', (await pool.query('SELECT email FROM customer_accounts WHERE id=$1', [otherId])).rows[0].email);
    for (const term of ['linked customer', '509876', email]) {
      const result = await app.inject({ url: `/v1/admin/customers?search=${encodeURIComponent(term)}`, headers: headers(admin.token) });
      assert.equal(result.statusCode, 200, result.body);
      const item = result.json().customers.find((item: { id: string }) => item.id === customerId);
      assert.ok(item); assert.equal(item.fullName, 'Linked Customer Name'); assert.equal(item.bookingCount, 1);
    }
    const empty = await app.inject({ url: `/v1/admin/customers?search=${otherId}`, headers: headers(admin.token) });
    assert.equal(empty.json().customers[0].fullName, null, 'Matching guest email alone must not assign contact details to an account');
    assert.equal((await app.inject({ url: '/v1/admin/customers?search=Unclaimed', headers: headers(admin.token) })).json().customers.length, 0);

    const threadId = (await pool.query<{ id: string }>('INSERT INTO support_threads(booking_id) VALUES($1) RETURNING id', [paid.bookingId])).rows[0]!.id;
    const messageId = (await pool.query<{ id: string }>("INSERT INTO support_messages(thread_id,sender_kind,sender_user_id,message) VALUES($1,'admin',$2,'Test-only support reply content') RETURNING id", [threadId, admin.id])).rows[0]!.id;
    await queueBookingNotice(pool, paid.bookingId, 'support_reply', messageId);
    const notices = await app.inject({ url: '/v1/admin/notifications', headers: headers(admin.token) });
    assert.equal(notices.statusCode, 200, notices.body);
    const reply = notices.json().notifications.find((item: { kind: string }) => item.kind === 'support_reply');
    assert.equal(reply.bookingId, paid.bookingId); assert.equal(reply.supportThreadId, threadId);
    assert.equal(reply.guestName, 'Linked Customer Name'); assert.equal(reply.hotelNameAr, 'فندق المراجعة');
    assert.equal(reply.canRetry, false);
    assert.ok(!notices.body.includes('encrypted_payload') && !notices.body.includes('Test-only support reply content'));
    await pool.query("UPDATE email_outbox SET state='failed',expires_at=now()+interval '1 hour' WHERE id=$1", [reply.id]);
    assert.equal((await app.inject({ url: '/v1/admin/notifications?state=failed', headers: headers(admin.token) })).json().notifications[0].canRetry, true);
    await pool.query("UPDATE email_outbox SET expires_at=now()-interval '1 second' WHERE id=$1", [reply.id]);
    assert.equal((await app.inject({ method: 'POST', url: `/v1/admin/notifications/${reply.id}/retry`, headers: headers(admin.token) })).statusCode, 409);

    for (const [identity, seconds] of [[admin.email, 300], [staff.email, 300], [email, 900]] as const) {
      const ip = `test-${randomUUID()}`;
      for (let i = 0; i < 10; i++) assert.equal((await sharedLoginLimit(identity, ip)).allowed, true);
      const blocked = await sharedLoginLimit(identity, ip);
      assert.equal(blocked.allowed, false); assert.ok(blocked.retryAfterSeconds <= seconds && blocked.retryAfterSeconds > seconds - 10);
      assert.equal((await sharedLoginLimit(identity.toUpperCase(), `new-${ip}`)).allowed, false, 'Changing IP/case cannot bypass the account limit');
    }
    assert.equal((await app.inject({ method: 'PATCH', url: `/v1/admin/staff/${staff.id}`, headers: headers(admin.token), payload: { isActive: false } })).statusCode, 200);
    assert.equal((await app.inject({ url: '/v1/auth/me', headers: headers(staff.token) })).statusCode, 401);
    assert.equal((await pool.query('SELECT count(*)::int AS count FROM bookings WHERE customer_id=$1', [customerId])).rows[0].count, 1);
  } finally { await app.close(); await pool.end(); }
});
