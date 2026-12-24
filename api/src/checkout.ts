import { createHmac, randomUUID, timingSafeEqual } from 'node:crypto';
import { pool, transaction, type Queryable } from './db.js';
import { ApiError } from './errors.js';
import { audit, lockPaymentInventory } from './inventory.js';
import { tokenHash } from './security.js';
import { queueBookingNotice } from './notifications.js';
import { z } from 'zod';
import { moyasarKeysMatchMode } from './config.js';
import type { EmailLanguage } from './email-template.js';

type Hold = { id: string; room_type_id: string; check_in: string; check_out: string; room_count: number; guest_count: number; total_halalas: number; status: string; expires_at: Date };
type Checkout = { id: string; hold_id: string; guest_name: string; guest_email: string; guest_phone: string; status: string; booking_id: string | null; expires_at: Date; client_token_hash: string; total_halalas: number; customer_id: string | null; channel: 'gateway' | 'whatsapp' };
export type VerifiedPayment = { id: string; status: string; amount: number; currency: string; metadata?: Record<string, unknown> | null; live?: boolean };

function secret(): string {
  const value = process.env.BOOKING_ACCESS_SECRET;
  if (!value || value.length < 32) throw new ApiError(503, 'Booking token configuration is incomplete');
  return value;
}

export function derivedToken(kind: string, id: string): string {
  return createHmac('sha256', secret()).update(`${kind}:${id}`).digest('base64url');
}

async function originalBookingAccess(client: Queryable, bookingId: string) {
  const candidate = derivedToken('booking', bookingId);
  const result = await client.query(`SELECT 1 FROM bookings WHERE id=$1 AND access_token_hash=$2 AND access_token_expires_at>now()`, [bookingId, tokenHash(candidate)]);
  return { accessToken: result.rowCount ? candidate : undefined, accessRecoveryRequired: !result.rowCount };
}

function matches(a: string | undefined, b: string | undefined): boolean {
  if (!a || !b) return false;
  const left = Buffer.from(a);
  const right = Buffer.from(b);
  return left.length === right.length && timingSafeEqual(left, right);
}

export function paymentMode(): 'whatsapp' | 'moyasar' | 'mock' | 'unconfigured' {
  if (process.env.ENABLE_WHATSAPP_RESERVATIONS === 'true') return 'whatsapp';
  if (process.env.NODE_ENV === 'production' && (process.env.MOYASAR_LIVE !== 'true' || process.env.ENABLE_LIVE_BOOKING !== 'true')) return 'unconfigured';
  if (moyasarKeysMatchMode()) return 'moyasar';
  if (process.env.MOYASAR_SECRET_KEY || process.env.MOYASAR_PUBLISHABLE_KEY || process.env.MOYASAR_WEBHOOK_SECRET) return 'unconfigured';
  if (process.env.NODE_ENV !== 'production' && process.env.DEV_BROWSER_MOCK === 'true') return 'mock';
  return 'unconfigured';
}

export async function createCheckout(input: { holdId: string; guestName: string; guestEmail: string; guestPhone: string; idempotencyKey: string; customerId?: string; language?: EmailLanguage }) {
  const mode = paymentMode();
  if (mode === 'unconfigured') throw new ApiError(503, 'Online checkout is not configured');
  const channel = mode === 'whatsapp' ? 'whatsapp' : 'gateway';
  secret();
  return transaction(async (client) => {
    if (input.customerId) {
      const customer = await client.query('SELECT id FROM customer_accounts WHERE id=$1 AND is_active=true AND lower(email)=lower($2) FOR SHARE', [input.customerId, input.guestEmail.trim()]);
      if (!customer.rowCount) throw new ApiError(401, 'Active customer account with matching email required');
    }
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 2))', [input.idempotencyKey]);
    const previous = await client.query<Checkout>(
      `SELECT c.*,h.total_halalas,h.subtotal_halalas,h.discount_halalas,h.discount_code
       FROM checkout_sessions c JOIN booking_holds h ON h.id=c.hold_id WHERE c.idempotency_key=$1`, [input.idempotencyKey]);
    if (previous.rows[0]) {
      const row = previous.rows[0];
      if (row.hold_id !== input.holdId || row.guest_name !== input.guestName || row.guest_email !== input.guestEmail || row.guest_phone !== input.guestPhone || row.customer_id !== (input.customerId ?? null)) throw new ApiError(409, 'Idempotency key already used for another checkout');
      if (row.channel !== channel) throw new ApiError(409, 'Checkout channel changed. Start a new reservation');
      return { ...publicCheckout(row, mode, true), ...(channel === 'whatsapp' ? { whatsappDetails: await whatsappQuoteDetails(client, row.id) } : {}) };
    }
    const hold = await client.query<Hold & {subtotal_halalas:number;discount_halalas:number;discount_code:string|null}>(`SELECT id,room_type_id,check_in::text,check_out::text,room_count,guest_count,total_halalas,status,expires_at,subtotal_halalas,discount_halalas,discount_code
      FROM booking_holds WHERE id=$1 FOR UPDATE`, [input.holdId]);
    const row = hold.rows[0];
    if (!row) throw new ApiError(404, 'Hold not found');
    if (row.status !== 'active' || row.expires_at.getTime() <= Date.now()) throw new ApiError(409, 'Hold expired');
    if (row.total_halalas < 100) throw new ApiError(409, 'Online payment requires at least SAR 1.00');
    const id = randomUUID();
    const inserted = await client.query<{ expires_at: Date }>(
      `INSERT INTO checkout_sessions (id,hold_id,guest_name,guest_email,guest_phone,client_token_hash,idempotency_key,expires_at,customer_id,channel,email_language)
       VALUES ($1,$2,$3,$4,$5,$6,$7,CASE WHEN $10='whatsapp' THEN (($11::date+1)::timestamp AT TIME ZONE 'Asia/Riyadh') ELSE $8 END,$9,$10,$12)
       RETURNING expires_at`,
      [id, input.holdId, input.guestName, input.guestEmail, input.guestPhone, tokenHash(derivedToken('checkout', id)), input.idempotencyKey, row.expires_at, input.customerId ?? null, channel, row.check_in, input.language ?? 'en']);
    if (channel === 'whatsapp') await client.query("UPDATE booking_holds SET status='expired' WHERE id=$1", [row.id]);
    return { ...publicCheckout({ ...row,id, expires_at: inserted.rows[0]!.expires_at, status: 'pending' }, mode, false),
      ...(channel === 'whatsapp' ? { whatsappDetails: await whatsappQuoteDetails(client, id) } : {}) };
  });
}

async function whatsappQuoteDetails(client: Queryable, checkoutId: string) {
  const result = await client.query(`SELECT c.guest_name AS "guestName",c.guest_email AS "guestEmail",c.guest_phone AS "guestPhone",
    h.check_in::text AS "checkIn",h.check_out::text AS "checkOut",h.room_count AS rooms,h.guest_count AS guests,
    ARRAY[hotel.name_ar,hotel.name_en,hotel.name_tr] AS hotel,ARRAY[r.name_ar,r.name_en,r.name_tr] AS room
    FROM checkout_sessions c JOIN booking_holds h ON h.id=c.hold_id
    JOIN room_types r ON r.id=h.room_type_id JOIN hotels hotel ON hotel.id=r.hotel_id WHERE c.id=$1`, [checkoutId]);
  return result.rows[0];
}

function publicCheckout(row: { id: string; expires_at: Date; total_halalas: number; status: string;subtotal_halalas?:number;discount_halalas?:number;discount_code?:string|null }, mode: ReturnType<typeof paymentMode>, reused: boolean) {
  return { id: row.id, clientToken: derivedToken('checkout', row.id), expiresAt: row.expires_at,
    amountHalalas: row.total_halalas,subtotalHalalas:row.subtotal_halalas??row.total_halalas,discountHalalas:row.discount_halalas??0,discountCode:row.discount_code??null, currency: 'SAR', status: row.status, mode,
    whatsappNumber: mode === 'whatsapp' ? process.env.WHATSAPP_RESERVATION_NUMBER : undefined,
    publishableKey: mode === 'moyasar' ? process.env.MOYASAR_PUBLISHABLE_KEY : undefined, reused };
}

export async function fetchMoyasarPayment(id: string): Promise<VerifiedPayment> {
  const key = process.env.MOYASAR_SECRET_KEY;
  if (paymentMode() !== 'moyasar' || !key) throw new ApiError(503, 'Moyasar is not configured');
  if (!z.uuid().safeParse(id).success) throw new ApiError(400, 'Invalid provider payment reference');
  try {
    const response = await fetch(`https://api.moyasar.com/v1/payments/${encodeURIComponent(id)}`, {
      headers: { Authorization: `Basic ${Buffer.from(`${key}:`).toString('base64')}` },
      redirect: 'error', signal: AbortSignal.timeout(10_000) });
    if (!response.ok) throw new ApiError(502, 'Could not verify payment with provider');
    // Fetch Payment does not document a live field; environment isolation comes
    // from matching API key prefixes. Keep only reconciliation fields, never
    // the card source/tokens returned by the provider.
    const parsed = z.object({ id: z.uuid(), status: z.enum(['initiated','paid','authorized','failed','refunded','captured','voided','verified','expired']),
      amount: z.number().int().nonnegative().max(Number.MAX_SAFE_INTEGER), currency: z.string().regex(/^[A-Z]{3}$/),
      metadata: z.record(z.string(), z.unknown()).nullish(), live: z.boolean().optional() }).safeParse(await response.json());
    if (!parsed.success || parsed.data.id !== id) throw new ApiError(502, 'Payment verification failed');
    if (parsed.data.live !== undefined && parsed.data.live !== (process.env.MOYASAR_LIVE === 'true')) throw new ApiError(409, 'Payment environment does not match');
    return parsed.data;
  } catch (error) {
    if (error instanceof ApiError) throw error;
    throw new ApiError(502, 'Could not verify payment with provider');
  }
}

export async function reconcilePayment(checkoutId: string, payment: VerifiedPayment) {
  if (payment.status !== 'paid') return { status: 'pending' as const };
  if (!payment.id || payment.id.length > 150 || !Number.isSafeInteger(payment.amount) || payment.amount < 0) throw new ApiError(400, 'Invalid payment details');
  // Never trust the callback/webhook amount; caller must provide a provider-fetched payment.
  return transaction(async (client) => {
    const checkoutResult = await client.query<Checkout>(`SELECT c.*,h.total_halalas FROM checkout_sessions c
      JOIN booking_holds h ON h.id=c.hold_id WHERE c.id=$1 FOR UPDATE OF c`, [checkoutId]);
    const checkout = checkoutResult.rows[0];
    if (!checkout) throw new ApiError(404, 'Checkout not found');
    if (checkout.channel !== 'gateway') throw new ApiError(409, 'Checkout requires manual confirmation');
    const existing = await client.query<{ id: string; checkout_id: string; status: string }>(
      "SELECT id,checkout_id,status FROM payment_attempts WHERE provider='moyasar' AND provider_reference=$1", [payment.id]);
    if (existing.rows[0] && existing.rows[0].checkout_id !== checkoutId) throw new ApiError(409, 'Payment belongs to another checkout');
    if (existing.rows[0]) return { status: checkout.status, bookingId: checkout.booking_id ?? undefined,
      ...(checkout.booking_id ? await originalBookingAccess(client, checkout.booking_id) : {}) };
    if (payment.metadata?.checkout_id !== checkoutId) throw new ApiError(409, 'Payment metadata does not match checkout');
    const holdResult = await client.query<Hold>(`SELECT id,room_type_id,check_in::text,check_out::text,room_count,guest_count,total_halalas,status,expires_at
      FROM booking_holds WHERE id=$1 FOR UPDATE`, [checkout.hold_id]);
    const hold = holdResult.rows[0]!;
    const unexpired = await lockPaymentInventory(client, hold.id, hold.room_type_id, checkout.expires_at);
    const attempt = await client.query<{ id: string }>(`INSERT INTO payment_attempts
      (hold_id,checkout_id,provider,provider_reference,amount_halalas,status,idempotency_key)
      VALUES ($1,$2,'moyasar',$3,$4,'paid',$5) RETURNING id`,
      [hold.id, checkoutId, payment.id, payment.amount, `moyasar:${payment.id}`]);
    let reason: string | undefined;
    if (payment.amount !== hold.total_halalas) reason = 'amount_mismatch';
    else if (payment.currency?.toUpperCase() !== 'SAR') reason = 'currency_mismatch';
    else if (checkout.status !== 'pending' || hold.status !== 'active') reason = 'duplicate_payment';
    else if (!unexpired) reason = 'expired_hold';
    if (reason) {
      await client.query(`INSERT INTO payment_exceptions (checkout_id,payment_attempt_id,reason) VALUES ($1,$2,$3)`, [checkoutId, attempt.rows[0]!.id, reason]);
      await client.query("UPDATE checkout_sessions SET status='manual_review' WHERE id=$1 AND status='pending'", [checkoutId]);
      await audit(client, null, 'payment.exception', 'checkout', checkoutId, { reason, paymentId: payment.id });
      return { status: 'manual_review' as const };
    }
    const bookingIdResult = await client.query<{ id: string }>('SELECT gen_random_uuid() AS id');
    const bookingId = bookingIdResult.rows[0]!.id;
    const accessToken = derivedToken('booking', bookingId);
    await client.query(`INSERT INTO bookings (id,hold_id,room_type_id,guest_name,guest_email,guest_phone,check_in,check_out,
      room_count,guest_count,total_halalas,status,access_token_hash,customer_id,funding_payment_attempt_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'confirmed',$12,$13,$14)`, [bookingId, hold.id, hold.room_type_id,
      checkout.guest_name, checkout.guest_email, checkout.guest_phone, hold.check_in, hold.check_out, hold.room_count,
      hold.guest_count, hold.total_halalas, tokenHash(accessToken), checkout.customer_id, attempt.rows[0]!.id]);
    await client.query('INSERT INTO booking_nights (booking_id,stay_date,price_halalas) SELECT $1,stay_date,price_halalas FROM hold_nights WHERE hold_id=$2', [bookingId, hold.id]);
    await client.query("UPDATE booking_holds SET status='converted' WHERE id=$1", [hold.id]);
    await client.query("UPDATE checkout_sessions SET status='confirmed',booking_id=$2 WHERE id=$1", [checkoutId, bookingId]);
    await client.query(`INSERT INTO hotel_settlement_entries (booking_id,hotel_id,gross_halalas)
      SELECT $1,r.hotel_id,$2 FROM room_types r WHERE r.id=$3`, [bookingId, hold.total_halalas, hold.room_type_id]);
    await audit(client, null, 'booking.payment_confirmed', 'booking', bookingId, { paymentId: payment.id });
    await queueBookingNotice(client, bookingId, 'booking_confirmation');
    return { status: 'confirmed' as const, bookingId, accessToken };
  });
}

export async function verifyCheckoutClient(checkoutId: string, token: string | undefined) {
  if (!token || token.length < 32 || token.length > 256) throw new ApiError(401, 'Checkout token required');
  const result = await pool.query('SELECT 1 FROM checkout_sessions WHERE id=$1 AND client_token_hash=$2', [checkoutId, tokenHash(token)]);
  if (!result.rowCount) throw new ApiError(401, 'Invalid checkout token');
}

export async function checkoutStatus(checkoutId: string, token: string | undefined) {
  await verifyCheckoutClient(checkoutId, token);
  const result = await pool.query<Checkout>(`SELECT c.*,h.total_halalas,h.subtotal_halalas,h.discount_halalas,h.discount_code
    FROM checkout_sessions c JOIN booking_holds h ON h.id=c.hold_id WHERE c.id=$1`, [checkoutId]);
  const row = result.rows[0]!;
  return { status: row.status === 'pending' && row.expires_at.getTime() <= Date.now() ? 'expired' : row.status,
    ...(row.channel === 'whatsapp' && row.status === 'pending' && row.expires_at.getTime() > Date.now()
      ? { whatsappCheckout: { ...publicCheckout(row, 'whatsapp', true), whatsappDetails: await whatsappQuoteDetails(pool, checkoutId) } } : {}),
    bookingId: row.booking_id ?? undefined, ...(row.booking_id ? await originalBookingAccess(pool, row.booking_id) : {}) };
}

export function validWebhookSecret(provided: string | undefined): boolean {
  return matches(provided, process.env.MOYASAR_WEBHOOK_SECRET);
}

export async function mockCheckoutPayment(checkoutId: string, token: string | undefined) {
  if (paymentMode() !== 'mock') throw new ApiError(404, 'Demo checkout is disabled');
  await verifyCheckoutClient(checkoutId, token);
  const result = await pool.query<{ total_halalas: number }>(`SELECT h.total_halalas FROM checkout_sessions c JOIN booking_holds h ON h.id=c.hold_id WHERE c.id=$1`, [checkoutId]);
  if (!result.rows[0]) throw new ApiError(404, 'Checkout not found');
  // Local demonstration only. Reuse the same reconciliation path with a mock-specific provider reference.
  return transaction(async (client) => {
    const checkout = await client.query<Checkout>('SELECT * FROM checkout_sessions WHERE id=$1 FOR UPDATE', [checkoutId]);
    const row = checkout.rows[0]!;
    if (row.channel !== 'gateway') throw new ApiError(409, 'Checkout requires manual confirmation');
    if (row.status === 'confirmed' && row.booking_id) return { status: 'confirmed', bookingId: row.booking_id,
      ...await originalBookingAccess(client, row.booking_id) };
    const hold = await client.query<Hold>(`SELECT id,room_type_id,check_in::text,check_out::text,room_count,guest_count,total_halalas,status,expires_at
      FROM booking_holds WHERE id=$1 FOR UPDATE`, [row.hold_id]);
    const h = hold.rows[0]!;
    const unexpired = await lockPaymentInventory(client, h.id, h.room_type_id, row.expires_at);
    if (row.status !== 'pending' || h.status !== 'active' || !unexpired) throw new ApiError(409, 'Checkout expired');
    const bookingId = (await client.query<{ id: string }>('SELECT gen_random_uuid() AS id')).rows[0]!.id;
    const accessToken = derivedToken('booking', bookingId);
    const payment = await client.query<{ id: string }>(`INSERT INTO payment_attempts (hold_id,checkout_id,provider,provider_reference,amount_halalas,status,idempotency_key)
      VALUES ($1,$2,'mock',$3,$4,'paid',$5) RETURNING id`, [h.id, checkoutId, `demo-${checkoutId}`, h.total_halalas, `demo:${checkoutId}`]);
    await client.query(`INSERT INTO bookings (id,hold_id,room_type_id,guest_name,guest_email,guest_phone,check_in,check_out,room_count,guest_count,total_halalas,status,access_token_hash,customer_id,funding_payment_attempt_id)
      VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'confirmed',$12,$13,$14)`, [bookingId, h.id, h.room_type_id, row.guest_name, row.guest_email, row.guest_phone, h.check_in, h.check_out, h.room_count, h.guest_count, h.total_halalas, tokenHash(accessToken), row.customer_id, payment.rows[0]!.id]);
    await client.query('INSERT INTO booking_nights (booking_id,stay_date,price_halalas) SELECT $1,stay_date,price_halalas FROM hold_nights WHERE hold_id=$2', [bookingId, h.id]);
    await client.query("UPDATE booking_holds SET status='converted' WHERE id=$1", [h.id]);
    await client.query("UPDATE checkout_sessions SET status='confirmed',booking_id=$2 WHERE id=$1", [checkoutId, bookingId]);
    await client.query(`INSERT INTO hotel_settlement_entries (booking_id,hotel_id,gross_halalas)
      SELECT $1,r.hotel_id,$2 FROM room_types r WHERE r.id=$3`, [bookingId, h.total_halalas, h.room_type_id]);
    await audit(client, null, 'booking.demo_confirmed', 'booking', bookingId, {});
    await queueBookingNotice(client, bookingId, 'booking_confirmation');
    return { status: 'confirmed', bookingId, accessToken };
  });
}
