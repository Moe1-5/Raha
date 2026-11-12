import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { buildApp } from './app.js';
import { databaseUrl } from './config.js';
import { pool } from './db.js';
import { deliverPendingEmails } from './notifications.js';
import { tokenHash } from './security.js';

test('WhatsApp drafts release inventory, preserve references and confirm once without a gateway payment', async () => {
  assert.match(new URL(databaseUrl()).pathname, /^\/raha_remaining_test_[a-f0-9]+$/);
  process.env.ENABLE_WHATSAPP_RESERVATIONS = 'true';
  process.env.WHATSAPP_RESERVATION_NUMBER = '+966500000001';
  process.env.EMAIL_OUTBOX_KEY = 'a'.repeat(64);
  const app = buildApp();
  try {
    const adminId = (await pool.query("INSERT INTO users(email,password_hash,role,totp_secret) VALUES ($1,'unused','admin','unused') RETURNING id",
      [`whatsapp-${randomUUID()}@example.invalid`])).rows[0].id;
    const token = randomUUID();
    await pool.query("INSERT INTO sessions(user_id,token_hash,expires_at) VALUES ($1,$2,now()+interval '1 hour')", [adminId, tokenHash(token)]);
    const admin = { authorization: `Bearer ${token}` };
    const hotel = (await pool.query("INSERT INTO hotels(slug,name_ar,name_en,name_tr,city,is_active) VALUES ($1,'فندق','Hotel','Otel','makkah',true) RETURNING id", [`whatsapp-${randomUUID()}`])).rows[0].id;
    const room = (await pool.query("INSERT INTO room_types(hotel_id,name_ar,name_en,name_tr,max_guests,is_active) VALUES ($1,'غرفة','Room','Oda',2,true) RETURNING id", [hotel])).rows[0].id;
    const checkIn = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    const checkOut = new Date(Date.now() + 4 * 86_400_000).toISOString().slice(0, 10);
    await pool.query('INSERT INTO inventory_days(room_type_id,stay_date,allotment,price_halalas) VALUES ($1,$2,1,22000)', [room, checkIn]);
    assert.equal((await app.inject('/v1/checkout/config')).json().mode, 'whatsapp');

    async function draft() {
      const hold = await app.inject({ method: 'POST', url: '/v1/holds', headers: { 'idempotency-key': randomUUID() },
        payload: { roomTypeId: room, checkIn, checkOut, rooms: 1, guests: 2 } });
      assert.equal(hold.statusCode, 201, hold.body);
      const create = { method: 'POST' as const, url: '/v1/checkout-sessions', headers: { 'idempotency-key': randomUUID() },
        payload: { holdId: hold.json().id, guestName: 'Guest Example', guestEmail: 'whatsapp-guest@example.invalid', guestPhone: '+966500000001' } };
      const checkout = await app.inject(create);
      assert.equal(checkout.statusCode, 201, checkout.body);
      assert.equal((await app.inject(create)).json().id, checkout.json().id);
      assert.equal((await pool.query('SELECT status FROM booking_holds WHERE id=$1', [hold.json().id])).rows[0].status, 'expired');
      return checkout.json();
    }
    const first = await draft();
    const second = await draft();
    const statusUrl = `/v1/checkout-sessions/${first.id}`;
    const confirmUrl = `/v1/admin/whatsapp-reservations/${first.id}/confirm`;
    assert.equal((await app.inject(statusUrl)).statusCode, 401);
    assert.equal((await app.inject({ method: 'POST', url: confirmUrl })).statusCode, 401);
    assert.equal((await app.inject({ url: `/v1/admin/whatsapp-reservations?reference=${first.id}`, headers: admin })).json().reservations.length, 1);
    const confirm = (url: string) => app.inject({ method: 'POST', url, headers: admin });
    const outcomes = await Promise.all([confirm(confirmUrl), confirm(`/v1/admin/whatsapp-reservations/${second.id}/confirm`)]);
    assert.deepEqual(outcomes.map(result => result.statusCode).sort(), [200, 409]);
    const winner = outcomes[0]!.statusCode === 200 ? first : second;
    assert.equal((await confirm(`/v1/admin/whatsapp-reservations/${winner.id}/confirm`)).json().reused, true);
    const confirmed = await app.inject({ url: `/v1/checkout-sessions/${winner.id}`, headers: { 'x-checkout-token': winner.clientToken } });
    assert.equal(confirmed.json().bookingId, winner.id);
    assert.equal(confirmed.json().status, 'confirmed');
    const booking = await app.inject({ url: `/v1/bookings/${winner.id}`, headers: { authorization: `Bearer ${confirmed.json().accessToken}` } });
    assert.equal(booking.json().totalHalalas, 22000);
    assert.equal((await pool.query('SELECT funding_payment_attempt_id FROM bookings WHERE id=$1', [winner.id])).rows[0].funding_payment_attempt_id, null);
    assert.equal((await pool.query('SELECT 1 FROM hotel_settlement_entries WHERE booking_id=$1', [winner.id])).rowCount, 0);
    assert.equal((await pool.query("SELECT 1 FROM email_outbox WHERE booking_id=$1 AND kind='booking_confirmation'", [winner.id])).rowCount, 1);
    const messages: string[] = [];
    await deliverPendingEmails(async mail => { if (mail.recipient === 'whatsapp-guest@example.invalid') messages.push(mail.text); });
    assert.equal(messages.length, 1);
    assert.match(messages[0]!, /Booking total/);
    assert.doesNotMatch(messages[0]!, /Paid \/ مدفوع/);
  } finally {
    await app.close();
    await pool.end();
  }
});
