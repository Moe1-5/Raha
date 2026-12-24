import { test } from 'node:test';
import assert from 'node:assert/strict';
import { adminBookingEmail, arrivalReminderAt, customerBookingEmail, hotelBookingEmail, hotelCheckInEmail, type BookingEmailDetails } from './booking-email-content.js';
import { plainEmailTemplate } from './email-template.js';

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
      const mail = hotelBookingEmail(booking,kind,language,false);
      assert.ok(mail.text.includes(booking[`hotel_name_${language}`]));
      assert.ok(mail.text.includes(booking[`room_name_${language}`]));
      for (const value of [booking.id, booking.guest_name, booking.guest_email, booking.guest_phone, 'Asia/Riyadh']) assert.ok(mail.text.includes(value));
      assert.ok(!mail.subject.includes(booking.guest_name));
      assert.ok(!mail.text.includes('1234.50'));
      assert.ok(!mail.text.includes('accessToken'));
      assert.ok(mail.html.includes(`lang="${language}"`));
      assert.ok(mail.html.includes(language === 'ar' ? 'dir="rtl"' : 'dir="ltr"'));
      assert.ok(mail.html.includes('10/11/2026'));
      if (kind !== 'hotel_booking_cancelled') {
        const paymentClaim = { ar: 'الدفع مستلم', en: 'payment received', tr: 'ödeme Raha tarafından alındı' }[language];
        assert.ok(!mail.text.includes(paymentClaim));
        assert.ok(hotelBookingEmail(booking,kind,language,true).text.includes(paymentClaim));
      }
    }
  }
});

test('customer confirmations are localized, safely escaped and distinguish quoted totals from payments', () => {
  const booking: BookingEmailDetails = { id: 'a92cf0cd-afad-46ba-8c8a-46306d4c5e08', guest_name: '<img src=x onerror="alert(1)">', guest_email: 'guest@example.invalid', guest_phone: '+60104228944',
    check_in: '2026-11-23', check_out: '2026-11-24', created_at: new Date('2026-11-22T22:00:00Z'), room_count: 1, guest_count: 2, total_halalas: 25000,
    hotel_name_ar: 'فندق الراحة', hotel_name_en: 'Raha hotel', hotel_name_tr: 'Raha otel',
    room_name_ar: 'غرفة مزدوجة', room_name_en: 'Double room', room_name_tr: 'Çift kişilik oda' };
  for (const language of ['ar', 'en', 'tr'] as const) {
    const mail = customerBookingEmail(booking, language, false, 'support@example.invalid');
    for (const value of [booking.id, booking.guest_email, booking.guest_phone, '23/11/2026', 'SAR 250.00', 'support@example.invalid']) {
      assert.ok(mail.text.includes(value));
      assert.ok(mail.html.includes(value));
    }
    assert.ok(mail.html.includes(`lang="${language}"`));
    assert.ok(mail.html.includes('&lt;img'));
    assert.ok(!mail.html.includes('<img'));
    assert.ok(!mail.subject.includes(booking.guest_email));
    assert.ok(mail.subject.includes('A92CF0CD'));
    assert.ok(mail.text.includes(booking[`hotel_name_${language}`]));
    for (const other of ['ar', 'en', 'tr'] as const) if (other !== language) assert.ok(!mail.text.includes(booking[`room_name_${other}`]));
    const paid = { ar: 'المبلغ المدفوع', en: 'Amount paid', tr: 'Ödenen tutar' }[language];
    assert.ok(!mail.text.includes(paid));
    assert.ok(customerBookingEmail(booking, language, true, 'support@example.invalid').text.includes(paid));
    const url = 'https://pilot.example.invalid/hotel/check-in#token=private-test-token&lang=' + language;
    const staff = hotelCheckInEmail(booking, language, url);
    assert.ok(staff.text.includes(url));
    assert.ok(staff.html.includes(url.replace('&', '&amp;')));
    assert.ok(!staff.subject.includes('private-test-token'));
    for (const event of ['admin_booking_confirmed', 'admin_guest_checked_in'] as const) {
      const admin = adminBookingEmail(booking, event, language, new Date('2026-11-23T06:00:00Z'));
      assert.ok(admin.html.includes(`lang="${language}"`));
      assert.ok(admin.text.includes('SAR 250.00'));
      assert.ok(!admin.text.includes('/hotel/check-in'));
      assert.ok(!admin.html.includes('<img'));
    }
  }
  const legacy = plainEmailTemplate('Security update', 'Your code\n123456\n\n<script>bad()</script>');
  assert.ok(legacy.includes('123456'));
  assert.ok(!legacy.includes('<script>'));
});
