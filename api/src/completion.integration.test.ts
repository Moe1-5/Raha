import { test, after } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { setTimeout as delay } from 'node:timers/promises';
import { buildApp } from './app.js';
import { pool } from './db.js';
import { createHold, setInventoryRange } from './inventory.js';
import { createCheckout, mockCheckoutPayment, reconcilePayment, fetchMoyasarPayment, paymentMode } from './checkout.js';
import { deliverPendingEmails, type DeliveryEmail } from './notifications.js';
import { tokenHash } from './security.js';
import { todayInSaudi } from './dates.js';

after(async () => { await pool.end(); });
const future = (days: number) => new Date(Date.now() + days * 86_400_000).toISOString().slice(0, 10);
const ip = () => `2001:db8:${randomBytes(12).toString('hex').match(/.{4}/g)!.join(':')}`;
const auth = (token: string) => ({ authorization: `Bearer ${token}` });

async function staffSession(role: 'admin' | 'hotel_staff') {
  const id = (await pool.query<{ id: string }>(`INSERT INTO users(email,password_hash,role,totp_secret)
    VALUES($1,'unused-fixture-hash',$2,'unused-fixture-secret') RETURNING id`, [`${randomUUID()}@example.invalid`, role])).rows[0]!.id;
  const token = randomBytes(32).toString('base64url');
  await pool.query("INSERT INTO sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 hour')", [id, tokenHash(token)]);
  return { id, headers: auth(token) };
}

async function fixture(allotment = 10) {
  const hotelId = (await pool.query<{ id: string }>(`INSERT INTO hotels(slug,name_ar,name_en,name_tr,city,is_active,is_published)
    VALUES($1,'فندق الاختبار','Completion Hotel','Test Otel','makkah',true,true) RETURNING id`, [`completion-${randomUUID()}`])).rows[0]!.id;
  const roomTypeId = (await pool.query<{ id: string }>(`INSERT INTO room_types(hotel_id,name_ar,name_en,name_tr,max_guests,is_active)
    VALUES($1,'غرفة مزدوجة','Double','Çift',2,true) RETURNING id`, [hotelId])).rows[0]!.id;
  await pool.query('INSERT INTO inventory_days(room_type_id,stay_date,allotment,price_halalas) VALUES($1,$2,$3,10000)', [roomTypeId, future(30), allotment]);
  return { hotelId, roomTypeId };
}

async function checkout(roomTypeId: string, email: string, customerId?: string) {
  const hold = await createHold({ roomTypeId, checkIn: future(30), checkOut: future(31), rooms: 1, guests: 2, idempotencyKey: randomUUID() });
  const session = await createCheckout({ holdId: hold.id, guestName: 'Completion Guest', guestEmail: email,
    guestPhone: '+966500000000', idempotencyKey: randomUUID(), customerId });
  return { holdId: hold.id, ...session };
}

test('optional customer accounts: single-use codes, secure guest claims, isolation and revocation', async () => {
  process.env.BOOKING_ACCESS_SECRET = 'completion-test-booking-secret-at-least-32-characters';
  process.env.DEV_BROWSER_MOCK = 'true';
  process.env.EMAIL_OUTBOX_KEY = randomBytes(32).toString('hex');
  process.env.EMAIL_FROM = 'raha@example.invalid';
  process.env.SMTP_HOST = '127.0.0.1';
  process.env.SMTP_INSECURE_LOCAL = 'true';
  const app = buildApp();
  const inbox: DeliveryEmail[] = [];
  const capture = async (email: DeliveryEmail) => { inbox.push(email); };
  const request = (email: string, remoteAddress = ip()) => app.inject({ method: 'POST', url: '/v1/customer-access/requests', remoteAddress, payload: { email } });
  const verify = (challengeId: string, code: string) => app.inject({ method: 'POST', url: '/v1/customer-access/verify', remoteAddress: ip(), payload: { challengeId, code } });
  async function challenge(email: string) {
    const response = await request(email);
    assert.equal(response.statusCode, 202, response.body);
    assert.equal(response.json().code, undefined);
    await deliverPendingEmails(capture, 50);
    const code = [...inbox].reverse().find(message => message.recipient === email.toLowerCase())!.text.match(/\n(\d{8})\n/)![1]!;
    return { id: response.json().challengeId as string, code };
  }
  try {
    const emailA = `customer-a-${randomUUID()}@example.invalid`;
    const first = await challenge(emailA.toUpperCase());
    const wrong = first.code === '00000000' ? '11111111' : '00000000';
    assert.equal((await verify(first.id, wrong)).statusCode, 400);
    const results = await Promise.all([verify(first.id, first.code), verify(first.id, first.code)]);
    assert.deepEqual(results.map(result => result.statusCode).sort(), [200, 400]);
    const a = results.find(result => result.statusCode === 200)!.json();
    assert.equal(a.customer.email, emailA);
    assert.equal((await verify(first.id, first.code)).statusCode, 400);
    const emailB = `customer-b-${randomUUID()}@example.invalid`;
    const other = await challenge(emailB);
    const b = (await verify(other.id, other.code)).json();
    const admin = await staffSession('admin'); const staff = await staffSession('hotel_staff');
    assert.equal((await app.inject({ url: '/v1/customer/me', headers: admin.headers })).statusCode, 401);
    assert.equal((await app.inject({ url: '/v1/admin/customers', headers: auth(a.token) })).statusCode, 401);
    assert.equal((await app.inject({ url: '/v1/admin/customers', headers: staff.headers })).statusCode, 403);
    const { roomTypeId, hotelId } = await fixture();
    const signed = await checkout(roomTypeId, emailA, a.customer.id);
    const paid = await mockCheckoutPayment(signed.id, signed.clientToken);
    const guest = await checkout(roomTypeId, emailA);
    const guestPaid = await mockCheckoutPayment(guest.id, guest.clientToken);
    const detail = await app.inject({ url: `/v1/admin/bookings/${paid.bookingId}`, headers: admin.headers });
    assert.equal(detail.statusCode, 200, detail.body);
    assert.equal(detail.json().nights.length, 1); assert.equal(detail.json().payments.length, 1);
    assert.equal(detail.json().booking.access_token_hash, undefined);
    assert.equal((await app.inject({ url: `/v1/admin/bookings/${paid.bookingId}`, headers: staff.headers })).statusCode, 403);
    const report = await app.inject({ url: `/v1/admin/reports?from=${todayInSaudi()}&to=${todayInSaudi()}&hotelId=${hotelId}`, headers: admin.headers });
    assert.equal(report.statusCode, 200, report.body);
    assert.equal(report.json().totals.bookings, 2); assert.equal(report.json().totals.confirmedGrossHalalas, 20000);
    assert.equal(report.json().totals.unallocatedSettlements, 2); assert.equal(report.json().timeZone, 'Asia/Riyadh');
    let bookings = await app.inject({ url: '/v1/customer/bookings', headers: auth(a.token) });
    assert.deepEqual(bookings.json().bookings.map((row: { id: string }) => row.id), [paid.bookingId]);
    assert.equal((await app.inject({ url: `/v1/bookings/${guestPaid.bookingId}`, headers: auth(a.token) })).statusCode, 404);
    const claim = (token: string, bookingToken?: string) => app.inject({ method: 'POST', url: `/v1/customer/bookings/${guestPaid.bookingId}/claim`,
      headers: { ...auth(token), ...(bookingToken ? { 'x-booking-token': bookingToken } : {}) } });
    assert.equal((await claim(a.token)).statusCode, 401);
    assert.equal((await claim(a.token, randomBytes(32).toString('base64url'))).statusCode, 404);
    assert.equal((await claim(b.token, guestPaid.accessToken)).statusCode, 404);
    assert.equal((await claim(a.token, guestPaid.accessToken)).statusCode, 200);
    assert.equal((await claim(a.token, guestPaid.accessToken)).json().reused, true);
    bookings = await app.inject({ url: '/v1/customer/bookings?limit=1', headers: auth(a.token) });
    assert.equal(bookings.json().pagination.nextOffset, 1);
    const next = await app.inject({ url: '/v1/customer/bookings?limit=1&offset=1', headers: auth(a.token) });
    assert.notEqual(bookings.json().bookings[0].id, next.json().bookings[0].id);
    assert.equal(next.json().pagination.hasMore, false);
    assert.equal((await app.inject({ url: `/v1/bookings/${paid.bookingId}`, headers: auth(b.token) })).statusCode, 404);
    assert.equal((await app.inject({ method: 'POST', url: `/v1/bookings/${paid.bookingId}/support`, headers: auth(b.token), remoteAddress: ip(), payload: { message: 'Not my booking' } })).statusCode, 404);
    assert.equal((await app.inject({ method: 'POST', url: `/v1/bookings/${paid.bookingId}/support`, headers: auth(a.token), remoteAddress: ip(), payload: { message: 'Please help me with this paid booking.' } })).statusCode, 201);
    assert.equal((await app.inject({ method: 'POST', url: `/v1/bookings/${paid.bookingId}/cancel`, headers: auth(a.token) })).statusCode, 404);
    const mismatched = await app.inject({ method: 'POST', url: '/v1/checkout-sessions', remoteAddress: ip(), headers: { ...auth(a.token), 'idempotency-key': randomUUID() },
      payload: { holdId: signed.holdId, guestName: 'Name', guestEmail: b.customer.email, guestPhone: '+966500000000' } });
    assert.equal(mismatched.statusCode, 400);
    const signedHold = await createHold({ roomTypeId, checkIn: future(30), checkOut: future(31), rooms: 1, guests: 2, idempotencyKey: randomUUID() });
    const signedHttp = await app.inject({ method: 'POST', url: '/v1/checkout-sessions', remoteAddress: ip(), headers: { ...auth(a.token), 'idempotency-key': randomUUID() },
      payload: { holdId: signedHold.id, guestName: 'Signed Guest', guestEmail: emailA, guestPhone: '+966500000000' } });
    assert.equal(signedHttp.statusCode, 201, signedHttp.body);
    assert.equal((await pool.query('SELECT customer_id FROM checkout_sessions WHERE id=$1', [signedHttp.json().id])).rows[0].customer_id, a.customer.id);
    const pending = await challenge(emailA);
    const disabled = await app.inject({ method: 'PATCH', url: `/v1/admin/customers/${a.customer.id}`, headers: admin.headers, payload: { isActive: false } });
    assert.equal(disabled.statusCode, 200, disabled.body);
    assert.equal((await app.inject({ url: '/v1/customer/me', headers: auth(a.token) })).statusCode, 401);
    const inactive = await request(emailA);
    assert.equal(inactive.statusCode, 202);
    assert.equal((await pool.query('SELECT 1 FROM customer_access_challenges WHERE id=$1', [inactive.json().challengeId])).rowCount, 0);
    await app.inject({ method: 'PATCH', url: `/v1/admin/customers/${a.customer.id}`, headers: admin.headers, payload: { isActive: true } });
    assert.equal((await verify(pending.id, pending.code)).statusCode, 400);
    const last = await challenge(`attempts-${randomUUID()}@example.invalid`);
    for (let i = 0; i < 5; i++) assert.equal((await verify(last.id, last.code === '00000000' ? '11111111' : '00000000')).statusCode, 400);
    assert.equal((await verify(last.id, last.code)).statusCode, 400);
    assert.equal((await pool.query('SELECT attempts FROM customer_access_challenges WHERE id=$1', [last.id])).rows[0].attempts, 5);
    const expired = await challenge(`expired-${randomUUID()}@example.invalid`);
    await pool.query("UPDATE customer_access_challenges SET expires_at=now()-interval '1 second' WHERE id=$1", [expired.id]);
    assert.equal((await verify(expired.id, expired.code)).statusCode, 400);
    const throttleIp = ip();
    for (let i = 0; i < 5; i++) assert.equal((await request(`throttle-${randomUUID()}@example.invalid`, throttleIp)).statusCode, 202);
    const limited = await request(`throttle-${randomUUID()}@example.invalid`, throttleIp);
    assert.equal(limited.statusCode, 429); assert.ok(Number(limited.headers['retry-after']) > 0);
    const secondB = await challenge(emailB);
    const anotherB = (await verify(secondB.id, secondB.code)).json();
    assert.equal((await app.inject({ method: 'POST', url: '/v1/customer/logout', headers: auth(b.token), payload: {} })).statusCode, 200);
    assert.equal((await app.inject({ url: '/v1/customer/me', headers: auth(b.token) })).statusCode, 401);
    assert.equal((await app.inject({ url: '/v1/customer/me', headers: auth(anotherB.token) })).statusCode, 200);
    assert.equal((await app.inject({ method: 'POST', url: '/v1/customer/logout', headers: auth(anotherB.token), payload: { allSessions: true } })).statusCode, 200);
    assert.equal((await app.inject({ url: '/v1/customer/me', headers: auth(anotherB.token) })).statusCode, 401);
    const expiredSession = randomBytes(32).toString('base64url');
    await pool.query("INSERT INTO customer_sessions(customer_id,token_hash,expires_at) VALUES($1,$2,now()-interval '1 second')", [b.customer.id, tokenHash(expiredSession)]);
    assert.equal((await app.inject({ url: '/v1/customer/me', headers: auth(expiredSession) })).statusCode, 401);
    await deliverPendingEmails(capture, 50);
    const audit = await pool.query('SELECT details::text FROM audit_events WHERE target_id=$1', [a.customer.id]);
    assert.ok(audit.rows.every(row => !row.details.includes(a.token) && !row.details.includes(first.code)));
  } finally {
    await app.close();
    delete process.env.EMAIL_OUTBOX_KEY; delete process.env.EMAIL_FROM; delete process.env.SMTP_HOST; delete process.env.SMTP_INSECURE_LOCAL;
  }
});

test('admin catalog edits, atomic date ranges, paginated lists and payment expiry while waiting for inventory', async () => {
  const app = buildApp();
  const admin = await staffSession('admin'); const staff = await staffSession('hotel_staff');
  const { roomTypeId, hotelId } = await fixture(1);
  try {
    const edit = await app.inject({ method: 'PATCH', url: `/v1/admin/hotels/${hotelId}`, headers: admin.headers,
      payload: { nameEn: 'Edited Hotel', nameTr: 'Düzenlenen Otel', city: 'madinah' } });
    assert.equal(edit.statusCode, 200, edit.body); assert.equal(edit.json().city, 'madinah');
    assert.equal((await app.inject({ method: 'PATCH', url: `/v1/admin/room-types/${roomTypeId}`, headers: admin.headers, payload: { nameEn: 'Updated Double', maxGuests: 3 } })).statusCode, 200);
    assert.equal((await app.inject({ method: 'PATCH', url: `/v1/admin/hotels/${hotelId}`, headers: staff.headers, payload: { isActive: false } })).statusCode, 403);
    assert.equal((await app.inject({ method: 'PATCH', url: `/v1/admin/hotels/${hotelId}`, headers: admin.headers, payload: {} })).statusCode, 400);
    const bulk = await app.inject({ method: 'PUT', url: `/v1/admin/room-types/${roomTypeId}/inventory`, headers: admin.headers,
      payload: { from: future(40), to: future(42), allotment: 2, priceHalalas: 20000 } });
    assert.equal(bulk.statusCode, 200, bulk.body); assert.equal(bulk.json().days.length, 3);
    await createHold({ roomTypeId, checkIn: future(41), checkOut: future(42), rooms: 1, guests: 2, idempotencyKey: randomUUID() });
    const before = (await pool.query('SELECT stay_date::text,allotment,price_halalas FROM inventory_days WHERE room_type_id=$1 ORDER BY stay_date', [roomTypeId])).rows;
    const beforeAudit = (await pool.query('SELECT count(*) FROM audit_events WHERE target_id=$1', [roomTypeId])).rows[0].count;
    await assert.rejects(() => setInventoryRange(admin.id, roomTypeId, future(40), future(42), 0, 30000), /Allotment/);
    assert.deepEqual((await pool.query('SELECT stay_date::text,allotment,price_halalas FROM inventory_days WHERE room_type_id=$1 ORDER BY stay_date', [roomTypeId])).rows, before);
    assert.equal((await pool.query('SELECT count(*) FROM audit_events WHERE target_id=$1', [roomTypeId])).rows[0].count, beforeAudit);
    for (const [url, key] of [['/v1/admin/audit', 'events'], ['/v1/admin/staff', 'staff'], ['/v1/admin/customers', 'customers'],
      ['/v1/admin/settlements', 'settlements'], ['/v1/admin/support', 'threads'], ['/v1/admin/notifications', 'notifications']] as const) {
      const page = await app.inject({ url: `${url}?limit=1`, headers: admin.headers });
      assert.equal(page.statusCode, 200, page.body); assert.ok(page.json()[key].length <= 1); assert.equal(page.json().pagination.offset, 0);
    }
    assert.equal((await app.inject({ url: '/v1/admin/audit?limit=201', headers: admin.headers })).statusCode, 400);
    const session = await checkout(roomTypeId, 'race@example.invalid');
    // This is a real database lock wait, not a simulated availability result.
    // The payment started while valid but must not confirm after its wait expires.
    await pool.query("UPDATE booking_holds SET expires_at=clock_timestamp()+interval '500 milliseconds' WHERE id=$1", [session.holdId]);
    const locker = await pool.connect();
    let payment: ReturnType<typeof reconcilePayment> | undefined;
    const paymentId = randomUUID();
    try {
      await locker.query('BEGIN');
      await locker.query('SELECT 1 FROM inventory_days WHERE room_type_id=$1 AND stay_date=$2 FOR UPDATE', [roomTypeId, future(30)]);
      payment = reconcilePayment(session.id, { id: paymentId, status: 'paid', amount: 10000, currency: 'SAR', metadata: { checkout_id: session.id } });
      let waiting = false;
      for (let attempt = 0; attempt < 40; attempt++) {
        const result = await pool.query("SELECT 1 FROM pg_stat_activity WHERE pid<>pg_backend_pid() AND wait_event_type='Lock' AND query LIKE 'SELECT i.stay_date FROM inventory_days%'");
        if (result.rowCount) { waiting = true; break; }
        await delay(20);
      }
      assert.ok(waiting, 'Payment must actually wait for the locked inventory');
      await delay(600);
      await locker.query('COMMIT');
    } finally { await locker.query('ROLLBACK'); locker.release(); }
    assert.equal((await payment!).status, 'manual_review');
    assert.equal((await pool.query('SELECT 1 FROM bookings WHERE hold_id=$1', [session.holdId])).rowCount, 0);
    const replacement = await createHold({ roomTypeId, checkIn: future(30), checkOut: future(31), rooms: 1, guests: 2, idempotencyKey: randomUUID() });
    assert.ok(replacement.id);
    assert.equal((await reconcilePayment(session.id, { id: paymentId, status: 'paid', amount: 10000, currency: 'SAR', metadata: { checkout_id: session.id } })).status, 'manual_review');
    const exception = await pool.query('SELECT reason FROM payment_exceptions WHERE checkout_id=$1', [session.id]);
    assert.deepEqual(exception.rows.map(row => row.reason), ['expired_hold']);
  } finally { await app.close(); }
});

test('Moyasar adapter and webhooks: documented response without live, authenticated retrieval, retries and safe failures', async () => {
  process.env.MOYASAR_SECRET_KEY = 'sk_test_fixture_only'; process.env.MOYASAR_PUBLISHABLE_KEY = 'pk_test_fixture_only';
  process.env.MOYASAR_WEBHOOK_SECRET = 'synthetic-webhook-secret'; process.env.MOYASAR_LIVE = 'false';
  const app = buildApp(); const originalFetch = globalThis.fetch;
  try {
    const { roomTypeId } = await fixture();
    const session = await checkout(roomTypeId, 'provider@example.invalid');
    const paymentId = randomUUID(); let calls = 0;
    const provider = { id: paymentId, status: 'paid', amount: 10000, currency: 'SAR', metadata: { checkout_id: session.id },
      source: { type: 'creditcard', number: 'redacted-fixture', token: 'never-store-provider-card-token' } };
    globalThis.fetch = async (url, options) => {
      calls++;
      assert.equal(String(url), `https://api.moyasar.com/v1/payments/${paymentId}`);
      assert.equal(new Headers(options?.headers).get('authorization'), `Basic ${Buffer.from('sk_test_fixture_only:').toString('base64')}`);
      assert.equal(options?.redirect, 'error');
      return new Response(JSON.stringify(provider), { status: 200 });
    };
    const safePayment = await fetchMoyasarPayment(paymentId);
    assert.equal(safePayment.live, undefined); assert.equal('source' in safePayment, false);
    const webhook = (secret = process.env.MOYASAR_WEBHOOK_SECRET, live = false, type = 'payment_paid') => app.inject({ method: 'POST', url: '/v1/webhooks/moyasar',
      payload: { id: randomUUID(), type, secret_token: secret, live, data: { id: paymentId, amount: 1, metadata: { checkout_id: randomUUID() } } } });
    const before = calls;
    assert.equal((await webhook('wrong')).statusCode, 401);
    assert.equal((await webhook(undefined, true)).statusCode, 409);
    assert.equal((await webhook(undefined, false, 'payment_failed')).json().ignored, true);
    assert.equal(calls, before);
    const confirmed = await app.inject({ method: 'POST', url: `/v1/checkout-sessions/${session.id}/confirm`, remoteAddress: ip(), headers: { 'x-checkout-token': session.clientToken }, payload: { paymentId } });
    assert.equal(confirmed.statusCode, 200, confirmed.body); assert.equal(confirmed.json().status, 'confirmed');
    assert.equal((await webhook()).statusCode, 200);
    assert.equal((await webhook()).statusCode, 200);
    assert.equal((await pool.query('SELECT 1 FROM bookings WHERE hold_id=$1', [session.holdId])).rowCount, 1);
    assert.equal((await pool.query('SELECT 1 FROM payment_attempts WHERE checkout_id=$1', [session.id])).rowCount, 1);
    for (const response of [{ ...provider, amount: '10000' }, { ...provider, id: randomUUID() }, { ...provider, currency: 'invalid' }, { ...provider, status: 'invented' }]) {
      globalThis.fetch = async () => new Response(JSON.stringify(response), { status: 200 });
      await assert.rejects(() => fetchMoyasarPayment(paymentId), /Payment verification failed/);
    }
    globalThis.fetch = async () => new Response('not-json', { status: 200 });
    await assert.rejects(() => fetchMoyasarPayment(paymentId), /Could not verify/);
    globalThis.fetch = async () => { throw new Error('private upstream detail'); };
    const failed = await app.inject({ method: 'POST', url: `/v1/checkout-sessions/${session.id}/confirm`, remoteAddress: ip(), headers: { 'x-checkout-token': session.clientToken }, payload: { paymentId } });
    assert.equal(failed.statusCode, 502); assert.equal(failed.body.includes('private upstream'), false);
    globalThis.fetch = async () => new Response(JSON.stringify({ ...provider, live: true }), { status: 200 });
    await assert.rejects(() => fetchMoyasarPayment(paymentId), /environment/);
    for (const status of ['initiated', 'failed', 'authorized', 'refunded', 'voided', 'expired']) {
      assert.equal((await reconcilePayment(session.id, { ...provider, status })).status, 'pending');
    }
    process.env.MOYASAR_SECRET_KEY = 'sk_live_wrong_environment'; assert.equal(paymentMode(), 'unconfigured');
  } finally {
    globalThis.fetch = originalFetch; await app.close();
    delete process.env.MOYASAR_SECRET_KEY; delete process.env.MOYASAR_PUBLISHABLE_KEY; delete process.env.MOYASAR_WEBHOOK_SECRET; delete process.env.MOYASAR_LIVE;
  }
});
