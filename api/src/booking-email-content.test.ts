import { test } from 'node:test';
import assert from 'node:assert/strict';
import { arrivalReminderAt, hotelBookingEmail, type BookingEmailDetails } from './booking-email-content.js';

test('arrival reminders use Saudi dates, including month/year boundaries and late bookings', () => {
  assert.equal(arrivalReminderAt('2027-01-01', 9, new Date('2026-12-01T00:00:00Z'))?.toISOString(), '2026-12-31T06:00:00.000Z');
  assert.equal(arrivalReminderAt('2028-03-01', 9, new Date('2028-02-01T00:00:00Z'))?.toISOString(), '2028-02-29T06:00:00.000Z');
  assert.equal(arrivalReminderAt('2026-11-02', 9, new Date('2026-11-01T05:59:59Z'))?.toISOString(), '2026-11-01T06:00:00.000Z');
  assert.equal(arrivalReminderAt('2026-11-02', 9, new Date('2026-11-01T06:00:00Z')), null);
  // It is already November 2 in Saudi Arabia even though UTC is still November 1.
  assert.equal(arrivalReminderAt('2026-11-02', 9, new Date('2026-11-01T21:01:00Z')), null);
  assert.equal(arrivalReminderAt('2026-11-01', 9, new Date('2026-11-01T00:00:00Z')), null);
  assert.throws(() => arrivalReminderAt('2026-11-02', 24), /Invalid/);
});

test('hotel emails contain fulfilment details in the selected language without financial/account secrets', () => {
  const booking: BookingEmailDetails = { id: 'reference-1', guest_name: 'Guest Example', guest_email: 'guest@example.invalid', guest_phone: '+966500000000',
    check_in: '2026-11-10', check_out: '2026-11-12', created_at: new Date('2026-11-01T00:00:00Z'), room_count: 2, guest_count: 4, total_halalas: 123450,
    hotel_name_ar: 'فندق عربي', hotel_name_en: 'English hotel', hotel_name_tr: 'Türkçe otel',
    room_name_ar: 'غرفة عربية', room_name_en: 'Double room', room_name_tr: 'Çift kişilik oda' };
  for (const language of ['ar','en','tr'] as const) {
    for (const kind of ['hotel_booking_confirmation','hotel_arrival_reminder','hotel_booking_cancelled'] as const) {
      const mail = hotelBookingEmail(booking,kind,language);
      assert.ok(mail.text.includes(booking[`hotel_name_${language}`]));
      assert.ok(mail.text.includes(booking[`room_name_${language}`]));
      for (const value of [booking.id, booking.guest_name, booking.guest_email, booking.guest_phone, 'Asia/Riyadh']) assert.ok(mail.text.includes(value));
      assert.ok(!mail.subject.includes(booking.guest_name));
      assert.ok(!mail.text.includes('1234.50'));
      assert.ok(!mail.text.includes('accessToken'));
    }
  }
});
