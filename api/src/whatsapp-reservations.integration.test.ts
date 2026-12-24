import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { buildApp } from './app.js';
import { databaseUrl } from './config.js';
import { todayInSaudi } from './dates.js';
import { pool } from './db.js';
import { deliverPendingEmails, type DeliveryEmail } from './notifications.js';
import { tokenHash } from './security.js';
import { bookingEmailDate } from './booking-email-content.js';

test('WhatsApp acceptance confirms once, alerts the booked hotel, and lists the stay for assigned staff', async () => {
  assert.match(new URL(databaseUrl()).pathname, /^\/raha_remaining_test_[a-f0-9]+$/);
  process.env.ENABLE_WHATSAPP_RESERVATIONS = 'true';
  process.env.WHATSAPP_RESERVATION_NUMBER = '+966500000001';
  process.env.EMAIL_OUTBOX_KEY = 'a'.repeat(64);
  const app = buildApp();
  try {
    async function user(role: 'admin' | 'hotel_staff') {
      const id = (await pool.query("INSERT INTO users(email,password_hash,role,totp_secret) VALUES ($1,'unused',$2,'unused') RETURNING id",
        [`whatsapp-${randomUUID()}@example.invalid`, role])).rows[0].id;
      const token = randomUUID();
      await pool.query("INSERT INTO sessions(user_id,token_hash,expires_at) VALUES ($1,$2,now()+interval '1 hour')", [id, tokenHash(token)]);
      return { id, headers: { authorization: `Bearer ${token}` } };
    }
    const { headers: admin } = await user('admin');
    const hotel = (await pool.query("INSERT INTO hotels(slug,name_ar,name_en,name_tr,city,is_active) VALUES ($1,'فندق','Hotel','Otel','makkah',true) RETURNING id", [`whatsapp-${randomUUID()}`])).rows[0].id;
    const otherHotel = (await pool.query("INSERT INTO hotels(slug,name_ar,name_en,name_tr,city,is_active) VALUES ($1,'فندق آخر','Other hotel','Diğer otel','madinah',true) RETURNING id", [`whatsapp-${randomUUID()}`])).rows[0].id;
    const staff = await user('hotel_staff');
    await pool.query('INSERT INTO user_hotel_assignments(user_id,hotel_id) VALUES($1,$2)', [staff.id, hotel]);
    const reception = 'whatsapp-reception@example.invalid';
    const guestEmail = 'whatsapp-guest@example.invalid';
    for (const [hotelId, email] of [[hotel, reception], [otherHotel, 'whatsapp-other-hotel@example.invalid']]) {
      const saved = await app.inject({ method: 'PUT', url: `/v1/admin/hotels/${hotelId}/booking-emails`, headers: admin,
        payload: { enabled: true, reminderEnabled: true, reminderHour: 9, recipients: [{ name: 'Reception', email, language: 'en' }] } });
      assert.equal(saved.statusCode, 200, saved.body);
    }
    const room = (await pool.query("INSERT INTO room_types(hotel_id,name_ar,name_en,name_tr,max_guests,is_active) VALUES ($1,'غرفة','Room','Oda',2,true) RETURNING id", [hotel])).rows[0].id;
    const checkIn = new Date(Date.now() + 3 * 86_400_000).toISOString().slice(0, 10);
    const checkOut = new Date(Date.now() + 4 * 86_400_000).toISOString().slice(0, 10);
    await pool.query('INSERT INTO inventory_days(room_type_id,stay_date,allotment,price_halalas) VALUES ($1,$2,1,22000)', [room, checkIn]);
    assert.equal((await app.inject('/v1/checkout/config')).json().mode, 'whatsapp');

    async function draft(arrival = checkIn, departure = checkOut, language: 'ar' | 'en' | 'tr' = 'en') {
      const hold = await app.inject({ method: 'POST', url: '/v1/holds', headers: { 'idempotency-key': randomUUID() },
        payload: { roomTypeId: room, checkIn: arrival, checkOut: departure, rooms: 1, guests: 2 } });
      assert.equal(hold.statusCode, 201, hold.body);
      const create = { method: 'POST' as const, url: '/v1/checkout-sessions', headers: { 'idempotency-key': randomUUID() },
        payload: { holdId: hold.json().id, guestName: 'Guest Example', guestEmail, guestPhone: '+966500000002', language } };
      const checkout = await app.inject(create);
      assert.equal(checkout.statusCode, 201, checkout.body);
      assert.equal(checkout.json().whatsappNumber, '+966500000001');
      assert.deepEqual(checkout.json().whatsappDetails, {
        hotel: ['فندق', 'Hotel', 'Otel'], room: ['غرفة', 'Room', 'Oda'],
        guestName: 'Guest Example', guestEmail, guestPhone: '+966500000002',
        checkIn: arrival, checkOut: departure, rooms: 1, guests: 2,
      });
      assert.equal((await app.inject(create)).json().id, checkout.json().id);
      assert.equal((await pool.query('SELECT status FROM booking_holds WHERE id=$1', [hold.json().id])).rows[0].status, 'expired');
      return checkout.json();
    }
    const first = await draft();
    const second = await draft();
    const arrivals = (hotelId: string) => app.inject({ url: `/v1/staff/hotels/${hotelId}/stays?date=${checkIn}&kind=arrivals`, headers: staff.headers });
    assert.deepEqual((await arrivals(hotel)).json().bookings, []);
    assert.equal((await pool.query('SELECT 1 FROM email_outbox WHERE booking_id IN ($1,$2)', [first.id, second.id])).rowCount, 0);
    const statusUrl = `/v1/checkout-sessions/${first.id}`;
    const confirmUrl = `/v1/admin/whatsapp-reservations/${first.id}/confirm`;
    assert.equal((await app.inject(statusUrl)).statusCode, 401);
    const restored = await app.inject({ url: statusUrl, headers: { 'x-checkout-token': first.clientToken } });
    assert.equal(restored.statusCode, 200, restored.body);
    assert.equal(restored.json().whatsappCheckout.id, first.id);
    assert.deepEqual(restored.json().whatsappCheckout.whatsappDetails, first.whatsappDetails);
    assert.equal((await app.inject({ url: statusUrl, headers: { 'x-checkout-token': randomUUID() } })).statusCode, 401);
    assert.equal((await app.inject({ method: 'POST', url: confirmUrl })).statusCode, 401);
    assert.equal((await app.inject({ url: `/v1/admin/whatsapp-reservations?reference=${first.id}`, headers: admin })).json().reservations.length, 1);
    const confirm = (url: string) => app.inject({ method: 'POST', url, headers: { ...admin, 'transfer-encoding': 'chunked' } });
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
    const queued = (await pool.query('SELECT booking_id,kind,recipient,available_at FROM email_outbox WHERE booking_id IN ($1,$2) ORDER BY kind', [first.id, second.id])).rows;
    assert.deepEqual(queued.map(({ booking_id, kind, recipient }) => [booking_id, kind, recipient]), [
      [winner.id, 'booking_confirmation', guestEmail],
      [winner.id, 'hotel_arrival_reminder', reception],
      [winner.id, 'hotel_booking_confirmation', reception],
    ]);
    const reminderDay = new Date(Date.parse(checkIn) - 86_400_000).toISOString().slice(0, 10);
    assert.equal(queued[1].available_at.toISOString(), `${reminderDay}T06:00:00.000Z`);

    const messages: DeliveryEmail[] = [];
    await deliverPendingEmails(async mail => { messages.push(mail); });
    const guestMail = messages.find(mail => mail.recipient === guestEmail);
    const hotelMail = messages.find(mail => mail.recipient === reception);
    assert.equal(messages.length, 2);
    assert.ok(guestMail && hotelMail);
    assert.ok(guestMail.html?.includes('lang="en"'));
    assert.ok(hotelMail.html?.includes('lang="en"'));
    assert.match(guestMail.text, /Booking total/);
    assert.doesNotMatch(guestMail.text, /Paid \/ مدفوع/);
    assert.doesNotMatch(hotelMail.text, /payment received/);
    for (const detail of [winner.id, 'Guest Example', 'Room', bookingEmailDate(checkIn), bookingEmailDate(checkOut)]) {
      assert.ok(hotelMail.text.includes(detail), `Hotel confirmation should include ${detail}`);
    }
    assert.ok(!hotelMail.text.includes(winner.clientToken) && !hotelMail.text.includes(confirmed.json().accessToken));

    const arrivalList = await arrivals(hotel);
    assert.equal(arrivalList.statusCode, 200, arrivalList.body);
    assert.deepEqual(arrivalList.json().bookings.map(({ id, status }: { id: string; status: string }) => [id, status]), [[winner.id, 'confirmed']]);
    assert.equal((await arrivals(otherHotel)).statusCode, 403);

    const today = todayInSaudi();
    const tomorrow = new Date(Date.parse(today) + 86_400_000).toISOString().slice(0, 10);
    await pool.query('INSERT INTO inventory_days(room_type_id,stay_date,allotment,price_halalas) VALUES ($1,$2,1,22000)', [room, today]);
    const sameDay = await draft(today, tomorrow, 'tr');
    const sameDayConfirmed = await confirm(`/v1/admin/whatsapp-reservations/${sameDay.id}/confirm`);
    assert.equal(sameDayConfirmed.statusCode, 200, sameDayConfirmed.body);
    const sameDayEmails = (await pool.query('SELECT kind FROM email_outbox WHERE booking_id=$1 ORDER BY kind', [sameDay.id])).rows;
    assert.deepEqual(sameDayEmails.map(row => row.kind), ['booking_confirmation', 'hotel_booking_confirmation']);
    const sameDayMessages: DeliveryEmail[] = [];
    await deliverPendingEmails(async mail => { sameDayMessages.push(mail); });
    const sameDayGuest = sameDayMessages.find(mail => mail.recipient === guestEmail)!;
    assert.ok(sameDayGuest.html?.includes('lang="tr"'));
    assert.match(sameDayGuest.text, /Rezervasyonunuz onaylandı/);
    assert.doesNotMatch(sameDayGuest.text, /Your booking is confirmed/);
    const checkedIn = await app.inject({ method: 'POST', url: `/v1/staff/hotels/${hotel}/bookings/${sameDay.id}/check-in`, headers: staff.headers });
    assert.equal(checkedIn.statusCode, 200, checkedIn.body);
    assert.equal(checkedIn.json().status, 'checked_in');
  } finally {
    await app.close();
    await pool.end();
  }
});
