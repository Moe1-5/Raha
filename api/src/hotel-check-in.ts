import { randomBytes } from 'node:crypto';
import { pool, transaction, type Queryable } from './db.js';
import { tokenHash } from './security.js';
import { ApiError } from './errors.js';
import { recordStayAction } from './operations.js';
import { hotelCheckInEmail, type BookingEmailDetails, type EmailLanguage } from './booking-email-content.js';
import { queueEmail } from './notifications.js';

export function publicSiteOrigin(): string | undefined {
  const configured = process.env.PUBLIC_SITE_URL;
  if (!configured) return undefined;
  try {
    const url = new URL(configured);
    const local = process.env.NODE_ENV !== 'production' && url.protocol === 'http:' && ['localhost', '127.0.0.1', '[::1]'].includes(url.hostname);
    if ((!local && url.protocol !== 'https:') || url.username || url.password || url.pathname !== '/' || url.search || url.hash) return undefined;
    return url.origin;
  } catch { return undefined; }
}

export async function queueHotelCheckInEmail(client: Queryable, booking: BookingEmailDetails & { hotel_id: string; now: Date }, contact: { id: string; email: string; language: EmailLanguage }) {
  const origin = publicSiteOrigin();
  if (!origin) return;
  const token = randomBytes(32).toString('base64url');
  const starts = new Date(`${booking.check_in}T00:00:00+03:00`);
  const expires = new Date(starts.getTime() + 86_400_000);
  if (expires <= booking.now) return;
  const link = await client.query(`INSERT INTO hotel_check_in_links(booking_id,hotel_id,recipient_id,recipient_email,token_hash,not_before,expires_at)
    VALUES($1,$2,$3,$4,$5,$6,$7) ON CONFLICT(booking_id,recipient_id) DO NOTHING RETURNING id`,
    [booking.id, booking.hotel_id, contact.id, contact.email, tokenHash(token), starts, expires]);
  if (!link.rowCount) return;
  const scheduled = new Date(starts.getTime() + 9 * 3_600_000);
  const url = `${origin}/hotel/check-in#token=${token}&lang=${contact.language}`;
  await queueEmail(client, { ...hotelCheckInEmail(booking, contact.language, url),
    kind: 'hotel_check_in', key: `hotel_check_in:${booking.id}:${contact.id}`, recipient: contact.email,
    bookingId: booking.id, hotelId: booking.hotel_id, recipientId: contact.id,
    availableAt: scheduled > booking.now ? scheduled : booking.now, expiresAt: expires,
  });
}

async function linkBooking(client: Queryable, token: string | undefined, lock: boolean) {
  if (!token || !/^[A-Za-z0-9_-]{43}$/.test(token)) throw new ApiError(410, 'Check-in link is invalid or expired');
  const row = (await client.query(`SELECT l.id AS "linkId",l.hotel_id AS "hotelId",l.recipient_id AS "recipientId",
    b.id,b.status,b.guest_name AS "guestName",b.guest_email AS "guestEmail",b.guest_phone AS "guestPhone",
    b.check_in::text AS "checkIn",b.check_out::text AS "checkOut",b.room_count AS rooms,b.guest_count AS guests,
    h.name_ar AS "hotelNameAr",h.name_en AS "hotelNameEn",h.name_tr AS "hotelNameTr",
    r.name_ar AS "roomNameAr",r.name_en AS "roomNameEn",r.name_tr AS "roomNameTr",c.language
    FROM hotel_check_in_links l JOIN bookings b ON b.id=l.booking_id JOIN room_types r ON r.id=b.room_type_id
    JOIN hotels h ON h.id=r.hotel_id AND h.id=l.hotel_id
    JOIN hotel_booking_email_recipients c ON c.id=l.recipient_id AND c.hotel_id=h.id AND c.email=l.recipient_email
    JOIN hotel_booking_email_settings s ON s.hotel_id=h.id AND s.enabled AND s.check_in_links_enabled
    WHERE l.token_hash=$1 AND l.revoked_at IS NULL AND b.status IN ('confirmed','checked_in')
      AND l.not_before<=clock_timestamp() AND l.expires_at>clock_timestamp()
    ${lock ? 'FOR UPDATE OF l,b' : ''}`, [tokenHash(token)])).rows[0];
  if (!row) throw new ApiError(410, 'Check-in link is invalid or expired');
  if (lock && !(await client.query('SELECT 1 FROM hotel_check_in_links WHERE id=$1 AND revoked_at IS NULL AND not_before<=clock_timestamp() AND expires_at>clock_timestamp()', [row.linkId])).rowCount) {
    throw new ApiError(410, 'Check-in link is invalid or expired');
  }
  return row;
}

export async function reviewHotelCheckIn(token: string | undefined) {
  const { linkId, recipientId, ...booking } = await linkBooking(pool, token, false);
  return { booking };
}

export async function confirmHotelCheckIn(token: string | undefined) {
  return transaction(async client => {
    const booking = await linkBooking(client, token, true);
    const result = await recordStayAction(client, null, booking.hotelId, booking.id, 'check-in', booking.recipientId);
    await client.query('UPDATE hotel_check_in_links SET consumed_at=COALESCE(consumed_at,clock_timestamp()) WHERE id=$1', [booking.linkId]);
    return result;
  });
}
