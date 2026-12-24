import type { Queryable } from './db.js';
import { arrivalReminderAt, hotelBookingEmail, type BookingEmailDetails, type EmailLanguage } from './booking-email-content.js';
import { queueEmail } from './notifications.js';
import { queueHotelCheckInEmail } from './hotel-check-in.js';

export const bookingEmailColumns = `b.id,b.created_at,b.guest_email,b.guest_name,b.guest_phone,b.check_in::text,b.check_out::text,
  b.room_count,b.guest_count,b.total_halalas,h.name_ar AS hotel_name_ar,h.name_en AS hotel_name_en,h.name_tr AS hotel_name_tr,
  r.name_ar AS room_name_ar,r.name_en AS room_name_en,r.name_tr AS room_name_tr`;

export async function queueHotelBookingEmails(client: Queryable, bookingId: string, cancelled = false): Promise<void> {
  if (!process.env.EMAIL_OUTBOX_KEY) return;
  // Serialize recipient selection with settings replacement. Otherwise removing
  // a contact between selection and the outbox FK insert could abort a paid
  // booking transaction. Callers queue notices within that booking transaction.
  await client.query(`SELECT h.id FROM bookings b JOIN room_types r ON r.id=b.room_type_id
    JOIN hotels h ON h.id=r.hotel_id WHERE b.id=$1 FOR KEY SHARE OF h`, [bookingId]);
  const booking = (await client.query<BookingEmailDetails & { hotel_id: string; now: Date; reminder_enabled: boolean; reminder_hour: number; payment_recorded: boolean; check_in_links_enabled: boolean }>(
    `SELECT ${bookingEmailColumns},h.id AS hotel_id,clock_timestamp() AS now,s.reminder_enabled,s.reminder_hour,s.check_in_links_enabled,
      b.funding_payment_attempt_id IS NOT NULL AS payment_recorded
     FROM bookings b JOIN room_types r ON r.id=b.room_type_id JOIN hotels h ON h.id=r.hotel_id
     JOIN hotel_booking_email_settings s ON s.hotel_id=h.id AND s.enabled
     WHERE b.id=$1 AND b.status=$2`, [bookingId, cancelled ? 'cancelled' : 'confirmed'])).rows[0];
  if (!booking) return;
  const recipients = await client.query<{ id: string; email: string; language: EmailLanguage }>(
    `SELECT c.id,c.email,c.language FROM hotel_booking_email_recipients c WHERE c.hotel_id=$1
     AND ($2=false OR EXISTS(SELECT 1 FROM email_outbox e WHERE e.booking_id=$3 AND e.notify_recipient_id=c.id
       AND e.kind='hotel_booking_confirmation')) ORDER BY c.id`, [booking.hotel_id, cancelled, bookingId]);
  for (const contact of recipients.rows) {
    const kind = cancelled ? 'hotel_booking_cancelled' : 'hotel_booking_confirmation';
    await queueEmail(client, { ...hotelBookingEmail(booking, kind, contact.language, booking.payment_recorded), kind,
      key: `${kind}:${bookingId}:${contact.id}`, recipient: contact.email, bookingId,
      hotelId: booking.hotel_id, recipientId: contact.id,
      expiresAt: cancelled ? undefined : new Date(`${booking.check_out}T00:00:00+03:00`),
    });
    const due = !cancelled && booking.reminder_enabled ? arrivalReminderAt(booking.check_in, booking.reminder_hour, booking.now) : null;
    if (due) await queueEmail(client, { ...hotelBookingEmail(booking, 'hotel_arrival_reminder', contact.language, booking.payment_recorded),
      kind: 'hotel_arrival_reminder', key: `hotel_arrival_reminder:${bookingId}:${contact.id}`,
      recipient: contact.email, bookingId, hotelId: booking.hotel_id, recipientId: contact.id,
      availableAt: due, expiresAt: new Date(`${booking.check_in}T00:00:00+03:00`),
    });
    if (!cancelled && booking.check_in_links_enabled) await queueHotelCheckInEmail(client, booking, contact);
  }
}

/** Recheck hotel ownership, contact membership and booking status just before dispatch.
 * Removing a contact or disabling delivery withdraws queued mail as well as future mail.
 */
export async function bookingEmailEligible(client: Queryable, emailId: string): Promise<boolean> {
  const result = await client.query(`SELECT 1 FROM email_outbox e LEFT JOIN bookings b ON b.id=e.booking_id
    WHERE e.id=$1 AND CASE
      WHEN e.kind IN ('admin_booking_confirmed','admin_guest_checked_in') THEN EXISTS (
        SELECT 1 FROM admin_booking_email_preferences p JOIN users u ON u.id=p.user_id
        WHERE u.id=e.notify_admin_user_id AND u.email=e.recipient AND u.role='admin' AND u.is_active
          AND b.id IS NOT NULL AND CASE WHEN e.kind='admin_booking_confirmed' THEN p.booking_confirmed ELSE p.guest_checked_in END)
      WHEN e.kind IN ('hotel_booking_confirmation','hotel_arrival_reminder','hotel_booking_cancelled','hotel_check_in') THEN EXISTS (
        SELECT 1 FROM hotel_booking_email_recipients c JOIN hotel_booking_email_settings s ON s.hotel_id=c.hotel_id
        JOIN room_types r ON r.hotel_id=c.hotel_id AND r.id=b.room_type_id
        WHERE c.id=e.notify_recipient_id AND c.hotel_id=e.notify_hotel_id AND c.email=e.recipient AND s.enabled
        AND ((e.kind='hotel_booking_cancelled' AND b.status='cancelled')
          OR (e.kind='hotel_booking_confirmation' AND b.status='confirmed' AND b.check_out>(clock_timestamp() AT TIME ZONE 'Asia/Riyadh')::date)
          OR (e.kind='hotel_arrival_reminder' AND s.reminder_enabled AND b.status='confirmed'
            AND b.check_in=(clock_timestamp() AT TIME ZONE 'Asia/Riyadh')::date+1)
          OR (e.kind='hotel_check_in' AND s.check_in_links_enabled AND b.status='confirmed'
            AND b.check_in=(clock_timestamp() AT TIME ZONE 'Asia/Riyadh')::date)))
      WHEN e.kind='booking_confirmation' AND e.booking_id IS NOT NULL THEN b.status<>'cancelled'
      ELSE true END`, [emailId]);
  return Boolean(result.rowCount);
}
