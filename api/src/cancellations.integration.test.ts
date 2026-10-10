import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { buildApp } from './app.js';
import { pool } from './db.js';
import { databaseUrl, isProduction } from './config.js';
import { tokenHash, hashPassword, newTotpSecret, totpCode } from './security.js';
import { todayInSaudi } from './dates.js';
import { availability, createHold, setInventory } from './inventory.js';
import { hotelCalendar, changeStayStatus } from './operations.js';

test('cancellation ownership, decisions, inventory locking, retry safety and financial separation', async t => {
  assert.ok(!isProduction && /^\/raha_remaining_test_[a-f0-9]+$/.test(new URL(databaseUrl()).pathname), 'Dedicated disposable remaining-work test database required');
  process.env.EMAIL_OUTBOX_KEY = 'b'.repeat(64);
  const app = buildApp();
  const password = 'SyntheticCancellationReview2026!', hash = await hashPassword(password);
  async function account(role: 'admin' | 'hotel_staff') {
    const secret = newTotpSecret(), token = randomBytes(32).toString('base64url');
    const id = (await pool.query('INSERT INTO users(email,password_hash,totp_secret,role) VALUES($1,$2,$3,$4) RETURNING id', [`cancel-${randomUUID()}@example.invalid`, hash, secret, role])).rows[0].id;
    await pool.query("INSERT INTO sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 hour')", [id, tokenHash(token)]);
    return { id, headers: { authorization: `Bearer ${token}` }, credentials: () => ({ adminPassword: password, adminTotp: totpCode(secret) }) };
  }
  async function fixture() {
    const admin = await account('admin'), staff = await account('hotel_staff'), token = randomBytes(32).toString('base64url');
    const hotel = (await pool.query("INSERT INTO hotels(slug,name_ar,name_en,name_tr,city,is_active,is_published) VALUES($1,'اختبار','Cancel Test','Test','makkah',true,true) RETURNING id", [`cancel-${randomUUID()}`])).rows[0].id;
    await pool.query('INSERT INTO user_hotel_assignments(user_id,hotel_id) VALUES($1,$2)', [staff.id, hotel]);
    const room = (await pool.query("INSERT INTO room_types(hotel_id,name_ar,name_en,name_tr,max_guests,is_active) VALUES($1,'غرفة','Room','Oda',2,true) RETURNING id", [hotel])).rows[0].id;
    const checkIn = todayInSaudi(), checkOut = new Date(Date.parse(`${checkIn}T00:00:00Z`) + 2 * 86400000).toISOString().slice(0, 10);
    const next = new Date(Date.parse(`${checkIn}T00:00:00Z`) + 86400000).toISOString().slice(0, 10);
    for (const date of [checkIn, next]) await pool.query('INSERT INTO inventory_days(room_type_id,stay_date,allotment,price_halalas) VALUES($1,$2,1,10000)', [room, date]);
    const hold = (await pool.query("INSERT INTO booking_holds(room_type_id,check_in,check_out,room_count,guest_count,total_halalas,status,expires_at,idempotency_key) VALUES($1,$2,$3,1,2,20000,'converted',now(),$4) RETURNING id", [room, checkIn, checkOut, randomUUID()])).rows[0].id;
    const email = `booking-${randomUUID()}@example.invalid`;
    const bookingId = (await pool.query("INSERT INTO bookings(hold_id,room_type_id,guest_name,guest_email,guest_phone,check_in,check_out,room_count,guest_count,total_halalas,status,access_token_hash) VALUES($1,$2,'Test Guest',$3,'+966500000000',$4,$5,1,2,20000,'confirmed',$6) RETURNING id", [hold, room, email, checkIn, checkOut, tokenHash(token)])).rows[0].id;
    for (const date of [checkIn, next]) await pool.query('INSERT INTO booking_nights(booking_id,stay_date,price_halalas) VALUES($1,$2,10000)', [bookingId, date]);
    await pool.query("INSERT INTO payment_attempts(hold_id,provider,provider_reference,amount_halalas,status,idempotency_key) VALUES($1,'mock',$2,20000,'paid',$3)", [hold, randomUUID(), randomUUID()]);
    const settlementId = (await pool.query('INSERT INTO hotel_settlement_entries(booking_id,hotel_id,gross_halalas) VALUES($1,$2,20000) RETURNING id', [bookingId, hotel])).rows[0].id;
    return { admin, staff, hotel, room, checkIn, checkOut, bookingId, email, hold, settlementId, headers: { authorization: `Bearer ${token}` } };
  }
  async function request(f: Awaited<ReturnType<typeof fixture>>, key = randomUUID(), reason = 'My travel plans have changed') {
    return app.inject({ method: 'POST', url: `/v1/bookings/${f.bookingId}/cancellations`, headers: { ...f.headers, 'idempotency-key': key }, payload: { reason }, remoteAddress: `test-${f.bookingId}` });
  }
  async function decision(f: Awaited<ReturnType<typeof fixture>>, id: string, status: 'approved' | 'declined', note = 'Reviewed and communicated to customer') {
    return app.inject({ method: 'POST', url: `/v1/admin/cancellations/${id}/decision`, headers: f.admin.headers, payload: { status, note, ...f.admin.credentials() } });
  }
  try {
    await t.test('guest/private-token and linked-account ownership only; no email-based access', async () => {
      const f = await fixture(), url = `/v1/bookings/${f.bookingId}/cancellations`;
      assert.equal((await app.inject({ url })).statusCode, 401);
      assert.equal((await app.inject({ url, headers: f.staff.headers })).statusCode, 404);
      assert.equal((await app.inject({ url, headers: f.admin.headers })).statusCode, 404);
      const customerId = (await pool.query('INSERT INTO customer_accounts(email) VALUES($1) RETURNING id', [f.email])).rows[0].id;
      const customerToken = randomBytes(32).toString('base64url'), headers = { authorization: `Bearer ${customerToken}` };
      await pool.query("INSERT INTO customer_sessions(customer_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 hour')", [customerId, tokenHash(customerToken)]);
      assert.equal((await app.inject({ url, headers })).statusCode, 404);
      await pool.query('UPDATE bookings SET customer_id=$2 WHERE id=$1', [f.bookingId, customerId]);
      assert.equal((await app.inject({ url, headers })).statusCode, 200);
      await pool.query('UPDATE customer_accounts SET is_active=false WHERE id=$1', [customerId]);
      assert.equal((await app.inject({ url, headers })).statusCode, 404);
      await pool.query("UPDATE bookings SET access_token_expires_at=now()-interval '1 minute' WHERE id=$1", [f.bookingId]);
      assert.equal((await app.inject({ url, headers: f.headers })).statusCode, 404);
      assert.equal((await app.inject({ url: '/v1/admin/cancellations' })).statusCode, 401);
      assert.equal((await app.inject({ url: '/v1/admin/cancellations', headers: f.staff.headers })).statusCode, 403);
    });
    await t.test('one pending request, immutable key binding, withdrawal and neutral payment state', async () => {
      const f = await fixture(), key = randomUUID();
      const created = await request(f, key); assert.equal(created.statusCode, 201, created.body);
      const id = created.json().id;
      assert.equal((await request(f, key)).json().reused, true);
      assert.equal((await request(f, key, 'A different reason')).statusCode, 409);
      const duplicate = await Promise.all([request(f), request(f)]);
      assert.ok(duplicate.every(r => r.statusCode === 409));
      assert.equal((await pool.query('SELECT status FROM bookings WHERE id=$1', [f.bookingId])).rows[0].status, 'confirmed');
      assert.equal((await availability(f.room, f.checkIn, f.checkOut, 1)).available, false);
      const settle = await app.inject({ method: 'PATCH', url: `/v1/admin/settlements/${f.settlementId}`, headers: f.admin.headers, payload: { hotelShareHalalas: 10000, status: 'settled', note: 'External payout record',externalReference:randomUUID(),...f.admin.credentials() } });
      assert.equal(settle.statusCode, 409, settle.body);
      const withdrawUrl = `/v1/bookings/${f.bookingId}/cancellations/${id}/withdraw`;
      assert.equal((await app.inject({ method: 'POST', url: withdrawUrl, headers: f.staff.headers })).statusCode, 404);
      assert.equal((await app.inject({ method: 'POST', url: withdrawUrl, headers: f.headers })).json().status, 'withdrawn');
      assert.equal((await app.inject({ method: 'POST', url: withdrawUrl, headers: f.headers })).json().reused, true);
      assert.equal((await decision(f, id, 'approved')).statusCode, 409);
      const fresh = await request(f); assert.equal(fresh.statusCode, 201, fresh.body);
      const declined = await decision(f, fresh.json().id, 'declined'); assert.equal(declined.statusCode, 200, declined.body);
      assert.equal((await pool.query('SELECT status FROM bookings WHERE id=$1', [f.bookingId])).rows[0].status, 'confirmed');
      const list = (await app.inject({ url: `/v1/bookings/${f.bookingId}/cancellations`, headers: f.headers })).json();
      assert.equal(list.requests.length, 2); assert.ok(list.requests.find((r: { status: string; decisionNote: string }) => r.status === 'declined').decisionNote);
    });
    await t.test('approval releases all nights exactly once; keeps gross, payment, ledger and audit', async () => {
      const f = await fixture(), created = await request(f), id = created.json().id;
      const url = `/v1/admin/cancellations/${id}/decision`;
      assert.equal((await app.inject({ method: 'POST', url, headers: f.staff.headers, payload: { status: 'approved', note: 'A valid decision note', ...f.admin.credentials() } })).statusCode, 403);
      assert.equal((await app.inject({ method: 'POST', url, headers: f.admin.headers, payload: { status: 'approved', note: 'A valid decision note', adminPassword: 'wrong', adminTotp: f.admin.credentials().adminTotp } })).statusCode, 400);
      const wrongTotp = f.admin.credentials().adminTotp === '000000' ? '111111' : '000000';
      assert.equal((await app.inject({ method: 'POST', url, headers: f.admin.headers, payload: { status: 'approved', note: 'A valid decision note', ...f.admin.credentials(), adminTotp: wrongTotp } })).statusCode, 400);
      assert.equal((await app.inject({ method: 'POST', url, headers: f.admin.headers, payload: { status: 'approved', note: 'A valid decision note', ...f.admin.credentials(), refundHalalas: 100 } })).statusCode, 400);
      const results = await Promise.all([decision(f, id, 'approved'), decision(f, id, 'approved')]);
      assert.ok(results.every(r => r.statusCode === 200), results.map(r => r.body).join('\n'));
      assert.deepEqual(results.map(r => r.json().reused).sort(), [false, true]);
      const booking = (await pool.query('SELECT status,total_halalas,cancelled_at FROM bookings WHERE id=$1', [f.bookingId])).rows[0];
      assert.equal(booking.status, 'cancelled'); assert.equal(booking.total_halalas, 20000); assert.ok(booking.cancelled_at);
      assert.equal((await pool.query('SELECT count(*) FROM booking_nights WHERE booking_id=$1', [f.bookingId])).rows[0].count, '2');
      assert.equal((await pool.query('SELECT status FROM payment_attempts WHERE hold_id=$1', [f.hold])).rows[0].status, 'paid');
      assert.equal((await pool.query('SELECT status FROM hotel_settlement_entries WHERE id=$1', [f.settlementId])).rows[0].status, 'pending');
      assert.equal((await pool.query("SELECT count(*) FROM audit_events WHERE target_id=$1 AND action='cancellation.approved'", [f.bookingId])).rows[0].count, '1');
      assert.equal((await pool.query("SELECT count(*) FROM email_outbox WHERE deduplication_key=$1", [`cancellation:${id}:approved`])).rows[0].count, '1');
      assert.equal((await availability(f.room, f.checkIn, f.checkOut, 1)).available, true);
      assert.ok((await hotelCalendar(f.hotel, f.checkIn, f.checkOut, true)).days.every(d => d.booked === 0 && d.available === 1));
      assert.equal((await decision(f, id, 'declined')).statusCode, 409);
      assert.equal((await request(f)).statusCode, 409);
      await assert.rejects(changeStayStatus(f.staff.id, f.hotel, f.bookingId, 'check-in'), /Only confirmed/);
      const competitors = await Promise.allSettled([createHold({ roomTypeId: f.room, checkIn: f.checkIn, checkOut: f.checkOut, rooms: 1, guests: 2, idempotencyKey: randomUUID() }), createHold({ roomTypeId: f.room, checkIn: f.checkIn, checkOut: f.checkOut, rooms: 1, guests: 2, idempotencyKey: randomUUID() })]);
      assert.equal(competitors.filter(r => r.status === 'fulfilled').length, 1);
      await assert.rejects(setInventory(f.admin.id, f.room, f.checkIn, 0, 10000), /Allotment cannot/);
      const audit = (await pool.query('SELECT details::text FROM audit_events WHERE target_id=$1', [f.bookingId])).rows.map(r => r.details).join('');
      assert.equal(audit.includes(password), false); assert.equal(audit.includes('adminTotp'), false);
    });
    await t.test('concurrent staff arrival and cancellation cannot both succeed', async () => {
      const f = await fixture(), id = (await request(f)).json().id;
      const competing = await Promise.allSettled([changeStayStatus(f.staff.id, f.hotel, f.bookingId, 'check-in'), decision(f, id, 'approved').then(r => { if (r.statusCode !== 200) throw new Error(r.body); return r; })]);
      assert.equal(competing.filter(r => r.status === 'fulfilled').length, 1);
      const state = (await pool.query('SELECT status FROM bookings WHERE id=$1', [f.bookingId])).rows[0].status;
      assert.ok(['cancelled', 'checked_in'].includes(state));
      if (state === 'checked_in') assert.equal((await decision(f, id, 'approved')).statusCode, 409);
      else assert.equal((await availability(f.room, f.checkIn, f.checkOut, 1)).available, true);
    });
    await t.test('competing new requests serialize before the partial unique index', async () => {
      const f = await fixture();
      const results = await Promise.all([request(f), request(f)]);
      assert.deepEqual(results.map(r => r.statusCode).sort(), [201, 409]);
      assert.equal((await pool.query("SELECT count(*) FROM cancellation_requests WHERE booking_id=$1 AND status='pending'", [f.bookingId])).rows[0].count, '1');
    });
  } finally { await app.close(); await pool.end(); }
});
