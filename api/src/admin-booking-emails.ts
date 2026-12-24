import type { Queryable } from './db.js';
import { adminBookingEmail, type BookingEmailDetails, type EmailLanguage } from './booking-email-content.js';
import { bookingEmailColumns } from './hotel-booking-emails.js';
import { queueEmail } from './notifications.js';

export type AdminBookingEmailKind = 'admin_booking_confirmed' | 'admin_guest_checked_in';
export async function queueAdminBookingEmail(client: Queryable, bookingId: string, kind: AdminBookingEmailKind): Promise<void> {
  if (!process.env.EMAIL_OUTBOX_KEY) return;
  const booking = (await client.query<BookingEmailDetails & { event_at: Date }>(
    `SELECT ${bookingEmailColumns},clock_timestamp() AS event_at FROM bookings b
     JOIN room_types r ON r.id=b.room_type_id JOIN hotels h ON h.id=r.hotel_id WHERE b.id=$1`, [bookingId])).rows[0];
  if (!booking) return;
  const contacts = await client.query<{ id: string; email: string; language: EmailLanguage }>(
    `SELECT u.id,u.email,p.language FROM admin_booking_email_preferences p JOIN users u ON u.id=p.user_id
     WHERE u.role='admin' AND u.is_active AND CASE WHEN $1='admin_booking_confirmed' THEN p.booking_confirmed ELSE p.guest_checked_in END`, [kind]);
  for (const contact of contacts.rows) await queueEmail(client, {
    ...adminBookingEmail(booking, kind, contact.language, booking.event_at), kind,
    key: `${kind}:${bookingId}:${contact.id}`, bookingId, recipient: contact.email, adminUserId: contact.id,
  });
}
