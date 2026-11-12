import { createHmac, timingSafeEqual } from 'node:crypto';
import { pool, transaction } from './db.js';
import { ApiError } from './errors.js';
import { audit, lockPaymentInventory } from './inventory.js';
import { tokenHash } from './security.js';
import { queueBookingNotice } from './notifications.js';

function devToken(bookingId: string): string {
  const secret = process.env.DEV_BOOKING_TOKEN_SECRET;
  if (!secret || secret.length < 32) throw new ApiError(503, 'Mock payment configuration is incomplete');
  return createHmac('sha256', secret).update(`booking:${bookingId}`).digest('base64url');
}

function validDevKey(provided: string | undefined): boolean {
  const expected = process.env.DEV_MOCK_PAYMENT_KEY;
  if (!expected || expected.length < 32 || !provided) return false;
  const a = Buffer.from(expected);
  const b = Buffer.from(provided);
  return a.length === b.length && timingSafeEqual(a, b);
}

export async function mockConfirm(input: {
  holdId: string; guestName: string; guestEmail: string; guestPhone: string;
  idempotencyKey: string; devKey: string | undefined;
}) {
  if (!validDevKey(input.devKey)) throw new ApiError(403, 'Mock payment not configured or invalid key');
  return transaction(async (client) => {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 1))', [input.idempotencyKey]);
    const previous = await client.query<{ hold_id: string; booking_id: string; access_token_hash: string; access_token_expires_at: Date; status: string }>(
      `SELECT p.hold_id,b.id AS booking_id,b.access_token_hash,b.access_token_expires_at,b.status FROM payment_attempts p
       JOIN bookings b ON b.hold_id=p.hold_id WHERE p.idempotency_key=$1`, [input.idempotencyKey]);
    if (previous.rows[0]) {
      if (previous.rows[0].hold_id !== input.holdId) throw new ApiError(409, 'Idempotency key already used for another hold');
      const bookingId = previous.rows[0].booking_id;
      const candidate = devToken(bookingId);
      const valid = previous.rows[0].access_token_hash === tokenHash(candidate) && previous.rows[0].access_token_expires_at.getTime() > Date.now();
      return { bookingId, accessToken: valid ? candidate : undefined, accessRecoveryRequired: !valid, status: previous.rows[0].status, reused: true };
    }
    const row = await client.query<{
      id: string; room_type_id: string; check_in: string; check_out: string; room_count: number;
      guest_count: number; total_halalas: number; status: string; expires_at: Date;
    }>(`SELECT id,room_type_id,check_in::text,check_out::text,room_count,guest_count,total_halalas,status,expires_at
         FROM booking_holds WHERE id=$1 FOR UPDATE`, [input.holdId]);
    const hold = row.rows[0];
    if (!hold) throw new ApiError(404, 'Hold not found');
    const unexpired = await lockPaymentInventory(client, hold.id, hold.room_type_id);
    if (hold.status !== 'active' || !unexpired) throw new ApiError(409, 'Hold has expired or was already confirmed');
    const payment = await client.query<{ id: string }>(
      `INSERT INTO payment_attempts (hold_id,provider,provider_reference,amount_halalas,status,idempotency_key)
       VALUES ($1,'mock',$2,$3,'paid',$4) RETURNING id`, [hold.id, `mock-${hold.id}`, hold.total_halalas, input.idempotencyKey]);
    const bookingIdResult = await client.query<{ id: string }>('SELECT gen_random_uuid() AS id');
    const bookingId = bookingIdResult.rows[0]!.id;
    const token = devToken(bookingId);
    await client.query(`INSERT INTO bookings (id,hold_id,room_type_id,guest_name,guest_email,guest_phone,check_in,check_out,room_count,guest_count,total_halalas,status,access_token_hash,funding_payment_attempt_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'confirmed',$12,$13)`,
    [bookingId, hold.id, hold.room_type_id, input.guestName, input.guestEmail, input.guestPhone, hold.check_in, hold.check_out, hold.room_count, hold.guest_count, hold.total_halalas, tokenHash(token), payment.rows[0]!.id]);
    await client.query(`INSERT INTO booking_nights (booking_id,stay_date,price_halalas)
      SELECT $1,stay_date,price_halalas FROM hold_nights WHERE hold_id=$2`, [bookingId, hold.id]);
    await client.query("UPDATE booking_holds SET status='converted' WHERE id=$1", [hold.id]);
    await audit(client, null, 'booking.mock_confirm', 'booking', bookingId, { paymentAttemptId: payment.rows[0]!.id });
    await queueBookingNotice(client, bookingId, 'booking_confirmation');
    return { bookingId, accessToken: token, status: 'confirmed', reused: false };
  });
}

export async function customerBooking(bookingId: string, authorization: string | undefined) {
  const token = authorization?.startsWith('Bearer ') ? authorization.slice(7) : '';
  if (token.length < 32 || token.length > 256) throw new ApiError(401, 'Booking access token required');
  const result = await pool.query(
    `SELECT b.id,b.guest_name AS "guestName",b.guest_email AS "guestEmail",b.guest_phone AS "guestPhone",
      b.check_in::text AS "checkIn",b.check_out::text AS "checkOut",b.room_count AS rooms,b.guest_count AS guests,
      b.total_halalas AS "totalHalalas",b.subtotal_halalas AS "subtotalHalalas",b.discount_halalas AS "discountHalalas",b.discount_code AS "discountCode",b.status,h.name_en AS "hotelName",r.name_en AS "roomTypeName"
     FROM bookings b JOIN room_types r ON r.id=b.room_type_id JOIN hotels h ON h.id=r.hotel_id
     WHERE b.id=$1 AND ((b.access_token_hash=$2 AND b.access_token_expires_at>clock_timestamp()) OR
       EXISTS(SELECT 1 FROM customer_sessions s JOIN customer_accounts c ON c.id=s.customer_id
         WHERE s.token_hash=$2 AND s.expires_at>clock_timestamp() AND c.is_active=true AND c.id=b.customer_id))`, [bookingId, tokenHash(token)]);
  if (!result.rows[0]) throw new ApiError(404, 'Booking not found');
  return result.rows[0];
}

export async function createSupportMessage(bookingId: string, authorization: string | undefined, message: string) {
  await customerBooking(bookingId, authorization);
  return transaction(async (client) => {
    const thread = await client.query<{ id: string }>(
      `INSERT INTO support_threads (booking_id) VALUES ($1) RETURNING id`, [bookingId]);
    await client.query("INSERT INTO support_messages (thread_id,sender_kind,message) VALUES ($1,'customer',$2)", [thread.rows[0]!.id, message]);
    return { threadId: thread.rows[0]!.id, status: 'open' };
  });
}

export async function supportThreadForCustomer(threadId: string, bookingId: string, authorization: string | undefined) {
  await customerBooking(bookingId, authorization);
  const found = await pool.query('SELECT id,status FROM support_threads WHERE id=$1 AND booking_id=$2', [threadId, bookingId]);
  if (!found.rows[0]) throw new ApiError(404, 'Support thread not found');
  const messages = await pool.query('SELECT id,sender_kind AS "senderKind",message,created_at AS "createdAt" FROM support_messages WHERE thread_id=$1 ORDER BY created_at', [threadId]);
  return { ...found.rows[0], messages: messages.rows };
}

export async function supportThreadsForCustomer(bookingId: string, authorization: string | undefined) {
  await customerBooking(bookingId, authorization);
  const result = await pool.query('SELECT id,status,created_at AS "createdAt" FROM support_threads WHERE booking_id=$1 ORDER BY created_at DESC', [bookingId]);
  return { threads: result.rows };
}

export async function replyToSupportThread(threadId: string, bookingId: string, authorization: string | undefined, message: string) {
  await customerBooking(bookingId, authorization);
  return transaction(async client => {
    const thread = await client.query("SELECT id FROM support_threads WHERE id=$1 AND booking_id=$2 AND status='open' FOR UPDATE", [threadId, bookingId]);
    if (!thread.rowCount) throw new ApiError(404, 'Open support thread not found');
    const created = await client.query<{ id: string }>("INSERT INTO support_messages (thread_id,sender_kind,message) VALUES ($1,'customer',$2) RETURNING id", [threadId, message]);
    return { id: created.rows[0]!.id };
  });
}
