import type { PoolClient } from 'pg';
import { pool, transaction, type Queryable } from './db.js';
import { ApiError } from './errors.js';
import { tokenHash, verifyPassword, verifyTotp } from './security.js';
import { audit } from './inventory.js';
import { queueEmail } from './notifications.js';
import { queueHotelBookingEmails } from './hotel-booking-emails.js';

const columns = `id,booking_id AS "bookingId",reason,status,decision_note AS "decisionNote",created_at AS "createdAt",decided_at AS "decidedAt"`;

async function ownedBooking(db: Queryable, id: string, authorization: string | undefined, lock = false) {
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (token.length < 32 || token.length > 256) throw new ApiError(401, 'Booking access token required');
  const result = await db.query<{ id: string; status: string; room_type_id: string }>(`SELECT b.id,b.status,b.room_type_id FROM bookings b
    WHERE b.id=$1 AND ((b.access_token_hash=$2 AND b.access_token_expires_at>clock_timestamp()) OR
      EXISTS(SELECT 1 FROM customer_sessions s JOIN customer_accounts c ON c.id=s.customer_id
        WHERE s.token_hash=$2 AND s.expires_at>clock_timestamp() AND c.is_active=true AND c.id=b.customer_id))
    ${lock ? 'FOR UPDATE OF b' : ''}`, [id, tokenHash(token)]);
  if (!result.rows[0]) throw new ApiError(404, 'Booking not found');
  return result.rows[0];
}

async function notice(client: PoolClient, bookingId: string, eventId: string, status: string) {
  if (!process.env.EMAIL_OUTBOX_KEY) return;
  const booking = (await client.query<{ guest_email: string }>('SELECT guest_email FROM bookings WHERE id=$1', [bookingId])).rows[0]!;
  const texts: Record<string, string> = {
    pending: 'استلمنا طلب الإلغاء. يبقى حجزك مؤكدًا إلى حين المراجعة.\nYour cancellation request was received. Your booking remains confirmed until review.\nİptal talebiniz alındı. İnceleme tamamlanana kadar rezervasyonunuz onaylı kalır.',
    approved: 'تم إلغاء الحجز وإتاحة الغرف مجددًا. الإلغاء ليس استردادًا للدفع؛ يُراجع الاسترداد بشكل منفصل.\nYour booking was cancelled and the rooms released. Cancellation is not a payment refund; refunds are reviewed separately.\nRezervasyon iptal edildi. İptal, para iadesi değildir; iadeler ayrıca incelenir.',
    declined: 'لم تتم الموافقة على طلب الإلغاء. راجع حسابك أو تواصل مع الدعم للتفاصيل.\nYour cancellation request was declined. View the decision in your account or contact support.\nİptal talebiniz reddedildi. Ayrıntılar için hesabınızı görüntüleyin veya destekle iletişime geçin.',
    withdrawn: 'تم سحب طلب الإلغاء. لم تتغير حالة الحجز.\nYour cancellation request was withdrawn. Your booking status is unchanged.\nİptal talebi geri çekildi. Rezervasyon durumu değişmedi.',
  };
  await queueEmail(client, { kind: 'booking_cancellation', key: `cancellation:${eventId}:${status}`, bookingId, recipient: booking.guest_email,
    subject: 'Raha — Cancellation request update / تحديث طلب الإلغاء',
    text: `${texts[status]}\n\nBooking reference / مرجع الحجز: ${bookingId}\n\nUse your private booking access or customer account to view the decision.\nاستخدم الوصول الخاص بالحجز أو حساب العميل لعرض القرار.` });
}

export async function customerCancellations(bookingId: string, authorization: string | undefined) {
  await ownedBooking(pool, bookingId, authorization);
  const requests = await pool.query(`SELECT ${columns} FROM cancellation_requests WHERE booking_id=$1 ORDER BY created_at DESC,id DESC LIMIT 20`, [bookingId]);
  return { requests: requests.rows };
}

export async function requestCancellation(bookingId: string, authorization: string | undefined, reason: string, idempotencyKey: string) {
  return transaction(async client => {
    const booking = await ownedBooking(client, bookingId, authorization, true);
    const previous = await client.query<{ bookingId: string; reason: string }>(`SELECT ${columns} FROM cancellation_requests WHERE idempotency_key=$1`, [idempotencyKey]);
    if (previous.rows[0]) {
      if (previous.rows[0].bookingId !== bookingId || previous.rows[0].reason !== reason) throw new ApiError(409, 'Idempotency key already used for another cancellation request');
      return { ...previous.rows[0], reused: true };
    }
    if (booking.status !== 'confirmed') throw new ApiError(409, 'Only unarrived confirmed bookings can request cancellation');
    if ((await client.query("SELECT 1 FROM cancellation_requests WHERE booking_id=$1 AND status='pending'", [bookingId])).rowCount) throw new ApiError(409, 'A cancellation request is already pending');
    const result = await client.query(`INSERT INTO cancellation_requests(booking_id,reason,idempotency_key) VALUES($1,$2,$3) RETURNING ${columns}`, [bookingId, reason, idempotencyKey]);
    await audit(client, null, 'cancellation.requested', 'booking', bookingId, { requestId: result.rows[0].id });
    await notice(client, bookingId, result.rows[0].id, 'pending');
    return { ...result.rows[0], reused: false };
  });
}

export async function withdrawCancellation(bookingId: string, requestId: string, authorization: string | undefined) {
  return transaction(async client => {
    await ownedBooking(client, bookingId, authorization, true);
    const found = await client.query(`SELECT ${columns} FROM cancellation_requests WHERE id=$1 AND booking_id=$2 FOR UPDATE`, [requestId, bookingId]);
    if (!found.rows[0]) throw new ApiError(404, 'Cancellation request not found');
    if (found.rows[0].status === 'withdrawn') return { ...found.rows[0], reused: true };
    if (found.rows[0].status !== 'pending') throw new ApiError(409, 'Cancellation request has already been decided');
    const changed = await client.query(`UPDATE cancellation_requests SET status='withdrawn',decided_at=clock_timestamp() WHERE id=$1 RETURNING ${columns}`, [requestId]);
    await audit(client, null, 'cancellation.withdrawn', 'booking', bookingId, { requestId });
    await notice(client, bookingId, requestId, 'withdrawn');
    return { ...changed.rows[0], reused: false };
  });
}

export async function decideCancellation(input: { requestId: string; adminId: string; adminPassword: string; adminTotp?: string; status: 'approved' | 'declined'; note: string }) {
  return transaction(async client => {
    // Consistent ordering: user -> booking -> request -> ordered inventory days.
    const user = (await client.query<{ password_hash: string; totp_secret: string }>("SELECT password_hash,totp_secret FROM users WHERE id=$1 AND role='admin' AND is_active=true FOR UPDATE", [input.adminId])).rows[0];
    if (!user || !await verifyPassword(input.adminPassword, user.password_hash) || (input.adminTotp !== undefined && !verifyTotp(user.totp_secret, input.adminTotp))) throw new ApiError(400, 'Reauthentication failed');
    const ref = (await client.query<{ booking_id: string }>('SELECT booking_id FROM cancellation_requests WHERE id=$1', [input.requestId])).rows[0];
    if (!ref) throw new ApiError(404, 'Cancellation request not found');
    const booking = (await client.query<{ status: string; room_type_id: string }>('SELECT status,room_type_id FROM bookings WHERE id=$1 FOR UPDATE', [ref.booking_id])).rows[0]!;
    const request = (await client.query(`SELECT ${columns} FROM cancellation_requests WHERE id=$1 FOR UPDATE`, [input.requestId])).rows[0]!;
    if (request.status !== 'pending') {
      if (request.status === input.status && request.decisionNote === input.note) return { ...request, reused: true };
      throw new ApiError(409, 'Cancellation request has already been decided');
    }
    if (input.status === 'approved') {
      if (booking.status !== 'confirmed') throw new ApiError(409, 'Only unarrived confirmed bookings can be cancelled');
      // Use the same inventory locks as holds, conversion and admin stock changes.
      // Counts exclude cancelled bookings; historical booking_nights stay intact.
      await client.query(`SELECT i.stay_date FROM inventory_days i JOIN booking_nights n ON n.stay_date=i.stay_date
        WHERE n.booking_id=$1 AND i.room_type_id=$2 ORDER BY i.stay_date FOR UPDATE OF i`, [ref.booking_id, booking.room_type_id]);
      await client.query("UPDATE bookings SET status='cancelled',cancelled_at=clock_timestamp() WHERE id=$1", [ref.booking_id]);
    }
    const result = await client.query(`UPDATE cancellation_requests SET status=$2,decision_note=$3,reviewed_by=$4,decided_at=clock_timestamp()
      WHERE id=$1 RETURNING ${columns}`, [input.requestId, input.status, input.note, input.adminId]);
    await audit(client, input.adminId, `cancellation.${input.status}`, 'booking', ref.booking_id, { requestId: input.requestId, refundIssued: false });
    await notice(client, ref.booking_id, input.requestId, input.status);
    if (input.status === 'approved') await queueHotelBookingEmails(client, ref.booking_id, true);
    return { ...result.rows[0], reused: false };
  });
}
