import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { test } from 'node:test';
import { buildApp } from './app.js';
import { databaseUrl } from './config.js';
import { pool } from './db.js';
import { todayInSaudi } from './dates.js';
import { tokenHash } from './security.js';
import { deliverPendingEmails, type DeliveryEmail } from './notifications.js';

test('private hotel links safely check in one stay and notify subscribed admins exactly once', async () => {
  assert.match(new URL(databaseUrl()).pathname, /^\/raha_remaining_test_[a-f0-9]+$/);
  Object.assign(process.env, { EMAIL_OUTBOX_KEY: randomBytes(32).toString('hex'), ENABLE_WHATSAPP_RESERVATIONS: 'true',
    WHATSAPP_RESERVATION_NUMBER: '+966500000001', PUBLIC_SITE_URL: 'https://pilot.example.invalid' });
  const app = buildApp();
  try {
    await pool.query("UPDATE email_outbox SET available_at=now()+interval '60 days' WHERE state='pending'");
    async function user(role: 'admin' | 'hotel_staff') {
      const email = `${randomUUID()}@example.invalid`;
      const id = (await pool.query("INSERT INTO users(email,password_hash,role,totp_secret) VALUES($1,'unused',$2,'unused') RETURNING id", [email, role])).rows[0].id;
      const token = randomBytes(32).toString('hex');
      await pool.query("INSERT INTO sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 hour')", [id, tokenHash(token)]);
      return { id, email, headers: { authorization: `Bearer ${token}` } };
    }
    const admin = await user('admin'), otherAdmin = await user('admin'), staff = await user('hotel_staff');
    const preferenceUrl = '/v1/admin/booking-email-preferences';
    assert.equal((await app.inject(preferenceUrl)).statusCode, 401);
    assert.equal((await app.inject({ url: preferenceUrl, headers: staff.headers })).statusCode, 403);
    assert.deepEqual((await app.inject({ url: preferenceUrl, headers: admin.headers })).json(), { email: admin.email, bookingConfirmed: false, guestCheckedIn: false, language: 'ar' });
    const preferences = { bookingConfirmed: true, guestCheckedIn: true, language: 'ar' };
    assert.equal((await app.inject({ method: 'PUT', url: preferenceUrl, headers: admin.headers, payload: { ...preferences, email: 'attacker@example.invalid' } })).statusCode, 400);
    assert.equal((await app.inject({ method: 'PUT', url: preferenceUrl, headers: admin.headers, payload: preferences })).statusCode, 200);
    assert.equal((await app.inject({ url: preferenceUrl, headers: otherAdmin.headers })).json().guestCheckedIn, false);
    const hotel = (await pool.query("INSERT INTO hotels(slug,name_ar,name_en,name_tr,city,is_active) VALUES($1,'فندق الراحة','Raha hotel','Raha otel','makkah',true) RETURNING id", ['check-in-' + randomUUID()])).rows[0].id;
    const room = (await pool.query("INSERT INTO room_types(hotel_id,name_ar,name_en,name_tr,max_guests,is_active) VALUES($1,'غرفة مزدوجة','Double room','Çift kişilik oda',2,true) RETURNING id", [hotel])).rows[0].id;
    await pool.query('INSERT INTO user_hotel_assignments(user_id,hotel_id) VALUES($1,$2)', [staff.id, hotel]);
    const today = todayInSaudi(), tomorrow = new Date(Date.parse(today) + 86400000).toISOString().slice(0, 10);
    await pool.query('INSERT INTO inventory_days(room_type_id,stay_date,allotment,price_halalas) VALUES($1,$2,50,25000)', [room, today]);
    const settingsUrl = `/v1/admin/hotels/${hotel}/booking-emails`;
    const settings = { enabled: true, reminderEnabled: false, reminderHour: 9, checkInLinksEnabled: true, recipients: [{ name: 'Reception', email: staff.email, language: 'en' }] };
    process.env.PUBLIC_SITE_URL = 'http://untrusted.example.invalid/';
    assert.equal((await app.inject({ method: 'PUT', url: settingsUrl, headers: admin.headers, payload: settings })).statusCode, 400);
    process.env.PUBLIC_SITE_URL = 'https://pilot.example.invalid';
    async function saveSettings(value = settings) {
      const response = await app.inject({ method: 'PUT', url: settingsUrl, headers: admin.headers, payload: value });
      assert.equal(response.statusCode, 200, response.body);
    }
    await saveSettings();
    async function booking() {
      const hold = await app.inject({ method: 'POST', url: '/v1/holds', headers: { 'idempotency-key': randomUUID() }, payload: { roomTypeId: room, checkIn: today, checkOut: tomorrow, rooms: 1, guests: 2 } });
      assert.equal(hold.statusCode, 201, hold.body);
      const checkout = await app.inject({ method: 'POST', url: '/v1/checkout-sessions', headers: { 'idempotency-key': randomUUID() }, payload: { holdId: hold.json().id, guestName: 'Hotel Link Guest', guestEmail: 'guest@example.invalid', guestPhone: '+966500000002', language: 'ar' } });
      assert.equal(checkout.statusCode, 201, checkout.body);
      const id = checkout.json().id;
      const accepted = await app.inject({ method: 'POST', url: `/v1/admin/whatsapp-reservations/${id}/confirm`, headers: admin.headers, payload: {} });
      assert.equal(accepted.statusCode, 200, accepted.body);
      return id;
    }
    const messages: DeliveryEmail[] = [];
    async function captureLink(id: string) {
      const queued = (await pool.query("SELECT available_at FROM email_outbox WHERE booking_id=$1 AND kind='hotel_check_in'", [id])).rows[0];
      assert.ok(queued);
      assert.ok(queued.available_at >= new Date(`${today}T09:00:00+03:00`));
      // Advance only the fixture's schedule; production uses the real Saudi clock.
      await pool.query("UPDATE email_outbox SET available_at=now() WHERE booking_id=$1 AND kind='hotel_check_in'", [id]);
      await deliverPendingEmails(async message => { messages.push(message); });
      const mail = messages.find(message => message.text.includes(id) && message.text.includes('/hotel/check-in#token='));
      assert.ok(mail);
      assert.ok(mail.html?.includes('Review booking and check in'));
      assert.equal(mail.recipient, staff.email);
      const token = mail.text.match(/#token=([A-Za-z0-9_-]{43})/)![1]!;
      assert.notEqual((await pool.query('SELECT token_hash FROM hotel_check_in_links WHERE booking_id=$1', [id])).rows[0].token_hash, token);
      return { 'x-hotel-check-in-token': token };
    }
    const first = await booking();
    const headers = await captureLink(first);
    assert.ok(messages.some(mail => mail.recipient === admin.email && mail.html?.includes('تم تأكيد حجز جديد')));
    assert.ok(!messages.some(mail => mail.recipient === otherAdmin.email));
    assert.equal((await app.inject('/v1/hotel-check-in')).statusCode, 410);
    assert.equal((await app.inject({ url: '/v1/hotel-check-in', headers: { 'x-hotel-check-in-token': randomBytes(32).toString('base64url') } })).statusCode, 410);
    for (let repeat = 0; repeat < 2; repeat++) {
      const review = await app.inject({ url: '/v1/hotel-check-in', headers });
      assert.equal(review.statusCode, 200, review.body);
      assert.equal(review.headers['cache-control'], 'no-store');
      assert.equal(review.json().booking.id, first);
      assert.equal(review.json().booking.status, 'confirmed');
      assert.ok(!review.body.includes(headers['x-hotel-check-in-token']));
    }
    assert.equal((await pool.query("SELECT 1 FROM email_outbox WHERE booking_id=$1 AND kind='admin_guest_checked_in'", [first])).rowCount, 0);
    await pool.query("UPDATE hotel_check_in_links SET not_before=now()+interval '1 minute' WHERE booking_id=$1", [first]);
    assert.equal((await app.inject({ url: '/v1/hotel-check-in', headers })).statusCode, 410);
    await pool.query("UPDATE hotel_check_in_links SET not_before=now()-interval '2 hours',expires_at=now()-interval '1 hour' WHERE booking_id=$1", [first]);
    assert.equal((await app.inject({ method: 'POST', url: '/v1/hotel-check-in', headers, payload: {} })).statusCode, 410);
    await pool.query('UPDATE hotel_check_in_links SET not_before=$2,expires_at=$3 WHERE booking_id=$1', [first, `${today}T00:00:00+03:00`, `${tomorrow}T00:00:00+03:00`]);
    // Support cancellation approval may own the admin row before waiting for
    // this booking. Queueing check-in mail must not take that row in reverse.
    const lockedAdmin = await pool.connect();
    let timeout: ReturnType<typeof setTimeout> | undefined;
    let outcomes;
    const pending: Promise<Awaited<ReturnType<typeof app.inject>>>[] = [];
    try {
      await lockedAdmin.query('BEGIN');
      await lockedAdmin.query('SELECT id FROM users WHERE id=$1 FOR UPDATE', [admin.id]);
      pending.push(...[1, 2].map(() => app.inject({ method: 'POST', url: '/v1/hotel-check-in', headers, payload: {} })));
      outcomes = await Promise.race([Promise.all(pending), new Promise<undefined>(resolve => { timeout = setTimeout(() => resolve(undefined), 5000); })]);
      assert.ok(outcomes, 'Check-in must not wait for the admin recipient row');
    } finally {
      if (timeout) clearTimeout(timeout);
      await lockedAdmin.query('ROLLBACK'); lockedAdmin.release();
      await Promise.all(pending);
    }
    assert.deepEqual(outcomes.map(result => result.statusCode), [200, 200]);
    assert.deepEqual(outcomes.map(result => result.json().reused).sort(), [false, true]);
    assert.equal((await pool.query("SELECT 1 FROM email_outbox WHERE booking_id=$1 AND kind='admin_guest_checked_in'", [first])).rowCount, 1);
    const audit = (await pool.query("SELECT details,actor_user_id FROM audit_events WHERE target_id=$1 AND action='booking.check-in'", [first])).rows;
    assert.equal(audit.length, 1);
    assert.equal(audit[0].details.source, 'hotel_email');
    assert.equal(audit[0].actor_user_id, null);
    await deliverPendingEmails(async mail => { messages.push(mail); });
    const arrivalMail = messages.find(mail => mail.recipient === admin.email && mail.text.includes('تم تسجيل وصول الضيف'));
    assert.ok(arrivalMail);
    assert.ok(arrivalMail.html?.includes(first));
    assert.ok(!arrivalMail.text.includes(headers['x-hotel-check-in-token']));

    const second = await booking();
    const portalUrl = `/v1/staff/hotels/${hotel}/bookings/${second}/check-in`;
    assert.equal((await app.inject({ method: 'POST', url: portalUrl, headers: otherAdmin.headers, payload: {} })).statusCode, 403);
    assert.equal((await app.inject({ method: 'POST', url: portalUrl, headers: staff.headers, payload: {} })).statusCode, 200);
    assert.equal((await app.inject({ method: 'POST', url: portalUrl, headers: staff.headers, payload: {} })).json().reused, true);
    assert.equal((await pool.query("SELECT 1 FROM email_outbox WHERE booking_id=$1 AND kind='admin_guest_checked_in'", [second])).rowCount, 1);
    await pool.query("UPDATE email_outbox SET available_at=now() WHERE booking_id=$1 AND kind='hotel_check_in'", [second]);
    await deliverPendingEmails(async mail => { messages.push(mail); });
    assert.equal((await pool.query("SELECT last_error_code FROM email_outbox WHERE booking_id=$1 AND kind='hotel_check_in'", [second])).rows[0].last_error_code, 'SUPPRESSED');

    const third = await booking(), revoked = await captureLink(third);
    await saveSettings({ ...settings, checkInLinksEnabled: false });
    assert.equal((await app.inject({ method: 'POST', url: '/v1/hotel-check-in', headers: revoked, payload: {} })).statusCode, 410);
    await saveSettings();
    assert.equal((await app.inject({ url: '/v1/hotel-check-in', headers: revoked })).statusCode, 410);
    const fourth = await booking(), cancelled = await captureLink(fourth);
    await pool.query("UPDATE bookings SET status='cancelled' WHERE id=$1", [fourth]);
    assert.equal((await app.inject({ method: 'POST', url: '/v1/hotel-check-in', headers: cancelled, payload: {} })).statusCode, 410);
    assert.equal((await pool.query("SELECT 1 FROM email_outbox WHERE booking_id=$1 AND kind='admin_guest_checked_in'", [third])).rowCount, 0);
    await saveSettings({ ...settings, enabled: false, recipients: [] });
    assert.equal((await app.inject({ url: '/v1/hotel-check-in', headers: revoked })).statusCode, 410);
    // Unsubscribing withdraws pending admin messages and cannot alter another admin.
    await app.inject({ method: 'PUT', url: preferenceUrl, headers: admin.headers, payload: { ...preferences, bookingConfirmed: false, guestCheckedIn: false } });
    assert.equal((await app.inject({ url: preferenceUrl, headers: otherAdmin.headers })).json().bookingConfirmed, false);
  } finally { await app.close(); await pool.end(); }
});
