import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { buildApp } from './app.js';
import { pool } from './db.js';
import { reconcilePayment } from './checkout.js';
import { hashPassword, newTotpSecret, totpCode } from './security.js';

test('guest checkout, support, admin payment and settlement boundaries', async () => {
  process.env.BOOKING_ACCESS_SECRET = 'integration-only-booking-access-secret-123456789';
  process.env.DEV_BROWSER_MOCK = 'true';
  const app = buildApp();
  try {
    const email = `admin-${randomUUID()}@example.invalid`;
    const password = 'long-local-test-password-123';
    const totpSecret = newTotpSecret();
    await pool.query("INSERT INTO users (email,password_hash,role,totp_secret) VALUES ($1,$2,'admin',$3)", [email, await hashPassword(password), totpSecret]);
    const login = await app.inject({ method: 'POST', url: '/v1/auth/login', payload: { email, password, totp: totpCode(totpSecret) } });
    assert.equal(login.statusCode, 200, login.body);
    const admin = { authorization: `Bearer ${login.json().token as string}` };
    const hotel = await app.inject({ method: 'POST', url: '/v1/admin/hotels', headers: admin, payload: { slug: `checkout-${randomUUID()}`, nameAr: 'فندق تجريبي', nameEn: 'Checkout Hotel', nameTr: 'Test Otel', city: 'makkah' } });
    assert.equal(hotel.statusCode, 201, hotel.body);
    const hotelId = hotel.json().id as string;
    const room = await app.inject({ method: 'POST', url: `/v1/admin/hotels/${hotelId}/room-types`, headers: admin, payload: { nameAr: 'غرفة تجريبية', nameEn: 'Double', nameTr: 'Çift', maxGuests: 2 } });
    assert.equal(room.statusCode, 201, room.body);
    const roomTypeId = room.json().id as string;
    const day = new Date(Date.now() + 10 * 86_400_000).toISOString().slice(0, 10);
    const out = new Date(Date.now() + 11 * 86_400_000).toISOString().slice(0, 10);
    await app.inject({ method: 'PUT', url: `/v1/admin/room-types/${roomTypeId}/inventory/${day}`, headers: admin, payload: { allotment: 3, priceHalalas: 22000 } });
    await app.inject({ method: 'PATCH', url: `/v1/admin/hotels/${hotelId}`, headers: admin, payload: { isActive: true } });
    await app.inject({ method: 'PATCH', url: `/v1/admin/room-types/${roomTypeId}`, headers: admin, payload: { isActive: true } });
    async function newCheckout() {
      const hold = await app.inject({ method: 'POST', url: '/v1/holds', headers: { 'idempotency-key': randomUUID() }, payload: { roomTypeId, checkIn: day, checkOut: out, rooms: 1, guests: 2 } });
      assert.equal(hold.statusCode, 201, hold.body);
      const checkout = await app.inject({ method: 'POST', url: '/v1/checkout-sessions', headers: { 'idempotency-key': randomUUID() }, payload: { holdId: hold.json().id, guestName: 'Guest Example', guestEmail: 'guest@example.invalid', guestPhone: '+966500000001' } });
      assert.equal(checkout.statusCode, 201, checkout.body);
      return { holdId: hold.json().id as string, id: checkout.json().id as string, token: checkout.json().clientToken as string };
    }
    const first = await newCheckout();
    const noToken = await app.inject({ method: 'POST', url: `/v1/dev/checkout-sessions/${first.id}/complete` });
    assert.equal(noToken.statusCode, 401);
    const paid = await app.inject({ method: 'POST', url: `/v1/dev/checkout-sessions/${first.id}/complete`, headers: { 'x-checkout-token': first.token } });
    assert.equal(paid.statusCode, 200, paid.body);
    assert.equal(paid.json().status, 'confirmed');
    const repeat = await app.inject({ method: 'POST', url: `/v1/dev/checkout-sessions/${first.id}/complete`, headers: { 'x-checkout-token': first.token } });
    assert.equal(repeat.json().bookingId, paid.json().bookingId);
    const guest = { authorization: `Bearer ${paid.json().accessToken as string}` };
    const message = await app.inject({ method: 'POST', url: `/v1/bookings/${paid.json().bookingId}/support`, headers: guest, payload: { message: 'Please confirm my arrival time.' } });
    assert.equal(message.statusCode, 201, message.body);
    const threadId = message.json().threadId as string;
    const adminReply = await app.inject({ method: 'POST', url: `/v1/admin/support/${threadId}/replies`, headers: admin, payload: { message: 'The front desk is ready for you.' } });
    assert.equal(adminReply.statusCode, 201, adminReply.body);
    const conversation = await app.inject({ method: 'GET', url: `/v1/bookings/${paid.json().bookingId}/support/${threadId}`, headers: guest });
    assert.equal(conversation.json().messages.length, 2);
    const forbiddenCancel = await app.inject({ method: 'POST', url: `/v1/bookings/${paid.json().bookingId}/cancel`, headers: guest });
    assert.equal(forbiddenCancel.statusCode, 404);
    const settlements = await app.inject({ method: 'GET', url: '/v1/admin/settlements', headers: admin });
    const entry = (settlements.json().settlements as { id: string; bookingId: string }[]).find(s => s.bookingId === paid.json().bookingId);
    assert.ok(entry);
    const recorded = await app.inject({ method: 'PATCH', url: `/v1/admin/settlements/${entry.id}`, headers: admin, payload: { hotelShareHalalas: 16000, status: 'recorded', note: 'Contract rate verified manually.',adminPassword:password,adminTotp:totpCode(totpSecret) } });
    assert.equal(recorded.statusCode, 200, recorded.body);

    const second = await newCheckout();
    await pool.query("UPDATE booking_holds SET expires_at=now() - interval '1 minute' WHERE id=$1", [second.holdId]);
    const late = await reconcilePayment(second.id, { id: randomUUID(), status: 'paid', amount: 22000, currency: 'SAR', metadata: { checkout_id: second.id }, live: false });
    assert.equal(late.status, 'manual_review');
    const exceptions = await app.inject({ method: 'GET', url: '/v1/admin/payment-exceptions', headers: admin });
    assert.ok((exceptions.json().exceptions as { checkoutId: string; reason: string }[]).some(e => e.checkoutId === second.id && e.reason === 'expired_hold'));
    const noBooking = await pool.query('SELECT id FROM bookings WHERE hold_id=$1', [second.holdId]);
    assert.equal(noBooking.rowCount, 0);

    const third = await newCheckout();
    const wrongAmount = await reconcilePayment(third.id, { id: randomUUID(), status: 'paid', amount: 21999, currency: 'SAR', metadata: { checkout_id: third.id }, live: false });
    assert.equal(wrongAmount.status, 'manual_review');
    const mismatchBooking = await pool.query('SELECT id FROM bookings WHERE hold_id=$1', [third.holdId]);
    assert.equal(mismatchBooking.rowCount, 0);
    const repeatedPaid = await reconcilePayment(third.id, { id: randomUUID(), status: 'paid', amount: 22000, currency: 'SAR', metadata: { checkout_id: third.id }, live: false });
    assert.equal(repeatedPaid.status, 'manual_review');
  } finally {
    await app.close();
    await pool.end();
  }
});
