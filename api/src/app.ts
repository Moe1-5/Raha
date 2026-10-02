import Fastify, { type FastifyRequest } from 'fastify';
import { z } from 'zod';
import { allowedOrigins, isProduction, trustedProxyAddresses } from './config.js';
import { pool, transaction } from './db.js';
import { ApiError } from './errors.js';
import { audit, availability, createHold, setInventory, setInventoryRange, setStaffBlock } from './inventory.js';
import { hashPassword, randomToken, tokenHash, verifyPassword, verifyTotp, newTotpSecret } from './security.js';
import { createSupportMessage, customerBooking, mockConfirm, replyToSupportThread, supportThreadForCustomer, supportThreadsForCustomer } from './bookings.js';
import { adminBookings, adminBookingDetail, adminReport, changeStayStatus, hotelCalendar, staffStays } from './operations.js';
import { checkoutStatus, createCheckout, fetchMoyasarPayment, mockCheckoutPayment, paymentMode, reconcilePayment, validWebhookSecret, verifyCheckoutClient } from './checkout.js';
import { consumePublicRateLimit } from './rate-limit.js';
import { requestBookingRecovery, recoverBookingAccess } from './booking-recovery.js';
import { queueBookingNotice } from './notifications.js';
import { changeAccountPassword, resetStaffCredentials } from './account-credentials.js';
import { customerIdentity, requestCustomerAccess, verifyCustomerAccess, claimGuestBooking } from './customer-accounts.js';
import { pageFields, pageResult } from './pagination.js';

const uuid = z.uuid();
const date = z.iso.date();
const names = { nameAr: z.string().trim().min(2).max(150), nameEn: z.string().trim().min(2).max(150), nameTr: z.string().trim().min(2).max(150) };

function parse<T>(schema: z.ZodType<T>, value: unknown): T {
  const result = schema.safeParse(value);
  if (!result.success) throw new ApiError(400, result.error.issues.map((issue) => `${issue.path.join('.')}: ${issue.message}`).join('; '));
  return result.data;
}

type Actor = { id: string; email: string; role: 'admin' | 'hotel_staff' };

async function actor(request: FastifyRequest, role?: Actor['role']): Promise<Actor> {
  const authorization = request.headers.authorization;
  if (!authorization?.startsWith('Bearer ')) throw new ApiError(401, 'Authentication required');
  const token = authorization.slice(7);
  if (token.length < 32 || token.length > 256) throw new ApiError(401, 'Invalid session');
  const result = await pool.query<Actor>(
    `SELECT u.id,u.email,u.role FROM sessions s JOIN users u ON u.id=s.user_id
       WHERE s.token_hash=$1 AND s.expires_at>now() AND u.is_active=true`, [tokenHash(token)]);
  const user = result.rows[0];
  if (!user) throw new ApiError(401, 'Invalid or expired session');
  if (role && user.role !== role) throw new ApiError(403, 'Insufficient permissions');
  return user;
}

async function assigned(actorId: string, hotelId: string): Promise<void> {
  const found = await pool.query('SELECT 1 FROM user_hotel_assignments WHERE user_id=$1 AND hotel_id=$2', [actorId, hotelId]);
  if (!found.rowCount) throw new ApiError(403, 'Hotel is not assigned to this account');
}

export function buildApp() {
  const app = Fastify({ logger: true, bodyLimit: 64 * 1024, trustProxy: trustedProxyAddresses.length ? trustedProxyAddresses : false });

  app.setErrorHandler((error, _request, reply) => {
    if (error instanceof ApiError) return reply.code(error.statusCode).send({ error: error.message });
    if (error && typeof error === 'object' && 'code' in error && error.code === '23505') return reply.code(409).send({ error: 'Record already exists' });
    if (error && typeof error === 'object' && 'statusCode' in error && typeof error.statusCode === 'number' && error.statusCode >= 400 && error.statusCode < 500) {
      // Parser errors can contain fragments of submitted credentials. Keep
      // their response generic and do not log the rejected request body.
      const message = error.statusCode === 413 ? 'Request body is too large'
        : error.statusCode === 415 ? 'Unsupported content type' : 'Invalid request';
      return reply.code(error.statusCode).send({ error: message });
    }
    app.log.error(error);
    return reply.code(500).send({ error: 'Internal server error' });
  });

  app.addHook('onRequest', async (request, reply) => {
    reply.header('Cache-Control', 'no-store').header('X-Content-Type-Options', 'nosniff').header('Referrer-Policy', 'no-referrer');
    const origin = request.headers.origin;
    if (!origin) return;
    if (!allowedOrigins.includes(origin)) throw new ApiError(403, 'Origin not allowed');
    reply.header('Access-Control-Allow-Origin', origin).header('Vary', 'Origin')
      .header('Access-Control-Allow-Headers', 'Authorization, Content-Type, Idempotency-Key, X-Checkout-Token, X-Booking-Token')
      .header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, OPTIONS');
    if (request.method === 'OPTIONS') return reply.code(204).send();
  });

  app.get('/health', async () => {
    await pool.query('SELECT 1');
    return { ok: true };
  });

  app.get('/v1/hotels', async () => {
    const result = await pool.query(
      `SELECT h.id,h.slug,h.name_ar AS "nameAr",h.name_en AS "nameEn",h.name_tr AS "nameTr",h.city,
        COALESCE(json_agg(json_build_object('id',r.id,'nameAr',r.name_ar,'nameEn',r.name_en,'nameTr',r.name_tr,'maxGuests',r.max_guests)) FILTER (WHERE r.id IS NOT NULL), '[]') AS "roomTypes"
       FROM hotels h LEFT JOIN room_types r ON r.hotel_id=h.id AND r.is_active=true
       WHERE h.is_active=true GROUP BY h.id ORDER BY h.created_at`);
    return { hotels: result.rows };
  });

  app.get('/v1/availability', async (request) => {
    const query = parse(z.object({ roomTypeId: uuid, checkIn: date, checkOut: date, rooms: z.coerce.number().int().min(1).max(10).default(1) }), request.query);
    return availability(query.roomTypeId, query.checkIn, query.checkOut, query.rooms);
  });

  app.post('/v1/holds', async (request, reply) => {
    const rateLimit = await consumePublicRateLimit('booking_hold', request.ip, 30, 15 * 60);
    if (!rateLimit.allowed) return reply.header('Retry-After', String(rateLimit.retryAfterSeconds)).code(429).send({ error: 'Too many booking attempts. Please wait before trying again.' });
    const input = parse(z.object({ roomTypeId: uuid, checkIn: date, checkOut: date, rooms: z.number().int().min(1).max(10), guests: z.number().int().min(1).max(50) }), request.body);
    const idempotencyKey = request.headers['idempotency-key'];
    if (typeof idempotencyKey !== 'string' || idempotencyKey.length < 16 || idempotencyKey.length > 128) throw new ApiError(400, 'Idempotency-Key header must be 16–128 characters');
    const hold = await createHold({ ...input, idempotencyKey });
    return reply.code(hold.reused ? 200 : 201).send(hold);
  });

  app.get('/v1/checkout/config', async () => ({ mode: paymentMode() }));
  app.post('/v1/checkout-sessions', async (request, reply) => {
    const rateLimit = await consumePublicRateLimit('checkout_session', request.ip, 12, 60 * 60);
    if (!rateLimit.allowed) return reply.header('Retry-After', String(rateLimit.retryAfterSeconds)).code(429).send({ error: 'Too many checkout attempts. Please wait before trying again.' });
    const input = parse(z.object({ holdId: uuid, guestName: z.string().trim().min(2).max(150), guestEmail: z.email().max(254), guestPhone: z.string().trim().min(7).max(30) }), request.body);
    const customer = request.headers.authorization ? await customerIdentity(request.headers.authorization) : undefined;
    if (customer && customer.email.toLowerCase() !== input.guestEmail.trim().toLowerCase()) throw new ApiError(400, 'Use the signed-in customer email for this booking');
    const idempotencyKey = request.headers['idempotency-key'];
    if (typeof idempotencyKey !== 'string' || idempotencyKey.length < 16 || idempotencyKey.length > 128) throw new ApiError(400, 'Idempotency-Key header must be 16–128 characters');
    const checkout = await createCheckout({ ...input, idempotencyKey, customerId: customer?.id });
    return reply.code(checkout.reused ? 200 : 201).send(checkout);
  });
  app.get('/v1/checkout-sessions/:checkoutId', async (request) => {
    const { checkoutId } = parse(z.object({ checkoutId: uuid }), request.params);
    return checkoutStatus(checkoutId, request.headers['x-checkout-token'] as string | undefined);
  });
  app.post('/v1/checkout-sessions/:checkoutId/confirm', async (request, reply) => {
    if (paymentMode() !== 'moyasar') throw new ApiError(503, 'Moyasar is not configured');
    const { checkoutId } = parse(z.object({ checkoutId: uuid }), request.params);
    const { paymentId } = parse(z.object({ paymentId: z.string().uuid() }), request.body);
    await verifyCheckoutClient(checkoutId, request.headers['x-checkout-token'] as string | undefined);
    const limit = await consumePublicRateLimit('payment_verify', request.ip, 60, 60 * 60);
    if (!limit.allowed) return reply.header('Retry-After', String(limit.retryAfterSeconds)).code(429).send({ error: 'Too many payment verification attempts. Please try again later.' });
    const payment = await fetchMoyasarPayment(paymentId);
    return reconcilePayment(checkoutId, payment);
  });
  app.post('/v1/webhooks/moyasar', async (request) => {
    if (paymentMode() !== 'moyasar') throw new ApiError(503, 'Moyasar is not configured');
    const event = parse(z.object({ id: z.string(), type: z.string(), secret_token: z.string(), live: z.boolean(), data: z.object({ id: z.string().uuid() }) }), request.body);
    if (!validWebhookSecret(event.secret_token)) throw new ApiError(401, 'Invalid webhook token');
    if (event.live !== (process.env.MOYASAR_LIVE === 'true')) throw new ApiError(409, 'Payment environment does not match');
    if (event.type !== 'payment_paid') return { ok: true, ignored: true };
    const payment = await fetchMoyasarPayment(event.data.id);
    const checkoutId = payment.metadata?.checkout_id;
    if (typeof checkoutId !== 'string' || !uuid.safeParse(checkoutId).success) throw new ApiError(409, 'Payment checkout reference missing');
    await reconcilePayment(checkoutId, payment);
    return { ok: true };
  });
  if (!isProduction) app.post('/v1/dev/checkout-sessions/:checkoutId/complete', async (request) => {
    const { checkoutId } = parse(z.object({ checkoutId: uuid }), request.params);
    return mockCheckoutPayment(checkoutId, request.headers['x-checkout-token'] as string | undefined);
  });

  app.post('/v1/booking-access/requests', async (request, reply) => {
    const limit = await consumePublicRateLimit('recovery_request', request.ip, 5, 15 * 60);
    if (!limit.allowed) return reply.header('Retry-After', String(limit.retryAfterSeconds)).code(429).send({ error: 'Too many recovery requests. Please try again later.' });
    const { bookingId, email } = parse(z.object({ bookingId: uuid, email: z.email().max(254) }), request.body);
    return reply.code(202).send(await requestBookingRecovery(bookingId, email));
  });

  app.post('/v1/booking-access/verify', async (request, reply) => {
    const limit = await consumePublicRateLimit('recovery_verify', request.ip, 20, 15 * 60);
    if (!limit.allowed) return reply.header('Retry-After', String(limit.retryAfterSeconds)).code(429).send({ error: 'Too many recovery attempts. Please try again later.' });
    const { recoveryId, code } = parse(z.object({ recoveryId: uuid, code: z.string().regex(/^\d{8}$/) }), request.body);
    reply.header('Cache-Control', 'no-store');
    return recoverBookingAccess(recoveryId, code);
  });

  app.post('/v1/customer-access/requests', async (request, reply) => {
    const limit = await consumePublicRateLimit('customer_access_request', request.ip, 5, 15 * 60);
    if (!limit.allowed) return reply.header('Retry-After', String(limit.retryAfterSeconds)).code(429).send({ error: 'Too many sign-in requests. Please try again later.' });
    const { email } = parse(z.object({ email: z.email().max(254) }), request.body);
    return reply.code(202).send(await requestCustomerAccess(email));
  });

  app.post('/v1/customer-access/verify', async (request, reply) => {
    const limit = await consumePublicRateLimit('customer_access_verify', request.ip, 20, 15 * 60);
    if (!limit.allowed) return reply.header('Retry-After', String(limit.retryAfterSeconds)).code(429).send({ error: 'Too many sign-in attempts. Please try again later.' });
    const { challengeId, code } = parse(z.object({ challengeId: uuid, code: z.string().regex(/^\d{8}$/) }), request.body);
    return verifyCustomerAccess(challengeId, code);
  });

  app.get('/v1/customer/me', async request => ({ customer: { ...await customerIdentity(request.headers.authorization), role: 'customer' } }));
  app.post('/v1/customer/logout', async request => {
    const customer = await customerIdentity(request.headers.authorization);
    const { allSessions } = parse(z.object({ allSessions: z.boolean().default(false) }), request.body ?? {});
    if (allSessions) await pool.query('DELETE FROM customer_sessions WHERE customer_id=$1', [customer.id]);
    else await pool.query('DELETE FROM customer_sessions WHERE token_hash=$1', [tokenHash(request.headers.authorization!.slice(7))]);
    return { ok: true };
  });
  app.get('/v1/customer/bookings', async request => {
    const customer = await customerIdentity(request.headers.authorization);
    const page = parse(z.object(pageFields), request.query);
    const result = await pool.query(`SELECT b.id,b.status,b.check_in::text AS "checkIn",b.check_out::text AS "checkOut",
      b.room_count AS rooms,b.guest_count AS guests,b.total_halalas AS "totalHalalas",b.created_at AS "createdAt",
      h.name_en AS "hotelName",r.name_en AS "roomTypeName"
      FROM bookings b JOIN room_types r ON r.id=b.room_type_id JOIN hotels h ON h.id=r.hotel_id
      WHERE b.customer_id=$1 ORDER BY b.created_at DESC,b.id DESC LIMIT $2 OFFSET $3`, [customer.id, page.limit + 1, page.offset]);
    return pageResult('bookings', result.rows, page);
  });
  app.post('/v1/customer/bookings/:bookingId/claim', async request => {
    const customer = await customerIdentity(request.headers.authorization);
    const { bookingId } = parse(z.object({ bookingId: uuid }), request.params);
    const bookingToken = request.headers['x-booking-token'];
    if (typeof bookingToken !== 'string') throw new ApiError(401, 'X-Booking-Token is required to claim a guest booking');
    return claimGuestBooking(customer.id, bookingId, bookingToken);
  });

  app.get('/v1/bookings/:bookingId', async (request) => {
    const { bookingId } = parse(z.object({ bookingId: uuid }), request.params);
    return customerBooking(bookingId, request.headers.authorization);
  });

  app.post('/v1/bookings/:bookingId/support', async (request, reply) => {
    const rateLimit = await consumePublicRateLimit('support_message', request.ip, 12, 60 * 60);
    if (!rateLimit.allowed) return reply.header('Retry-After', String(rateLimit.retryAfterSeconds)).code(429).send({ error: 'Too many support messages. Please wait before trying again.' });
    const { bookingId } = parse(z.object({ bookingId: uuid }), request.params);
    const { message } = parse(z.object({ message: z.string().trim().min(5).max(4000) }), request.body);
    return reply.code(201).send(await createSupportMessage(bookingId, request.headers.authorization, message));
  });

  app.get('/v1/bookings/:bookingId/support', async (request) => {
    const { bookingId } = parse(z.object({ bookingId: uuid }), request.params);
    return supportThreadsForCustomer(bookingId, request.headers.authorization);
  });

  app.post('/v1/bookings/:bookingId/support/:threadId/replies', async (request, reply) => {
    const limit = await consumePublicRateLimit('support_message', request.ip, 12, 60 * 60);
    if (!limit.allowed) return reply.header('Retry-After', String(limit.retryAfterSeconds)).code(429).send({ error: 'Too many support messages. Please try again later.' });
    const { bookingId, threadId } = parse(z.object({ bookingId: uuid, threadId: uuid }), request.params);
    const { message } = parse(z.object({ message: z.string().trim().min(5).max(4000) }), request.body);
    return reply.code(201).send(await replyToSupportThread(threadId, bookingId, request.headers.authorization, message));
  });

  app.get('/v1/bookings/:bookingId/support/:threadId', async (request) => {
    const { bookingId, threadId } = parse(z.object({ bookingId: uuid, threadId: uuid }), request.params);
    return supportThreadForCustomer(threadId, bookingId, request.headers.authorization);
  });

  app.post('/v1/auth/login', async (request, reply) => {
    const input = parse(z.object({ email: z.email().max(254), password: z.string().min(1), totp: z.string().regex(/^\d{6}$/) }), request.body);
    const networkLimit = await consumePublicRateLimit('admin_login', request.ip, 20, 15 * 60);
    if (!networkLimit.allowed) return reply.header('Retry-After', String(networkLimit.retryAfterSeconds)).code(429)
      .send({ error: `Too many login attempts from this network. Try again in ${networkLimit.retryAfterSeconds} seconds.` });
    const subjectHash = tokenHash(input.email.trim().toLowerCase());
    const attempts = await pool.query<{ attempts: number; retry_after_seconds: number }>(`INSERT INTO auth_rate_limits (subject_hash,attempts,window_end)
      VALUES ($1,1,now() + interval '15 minutes') ON CONFLICT (subject_hash) DO UPDATE SET
      attempts=CASE WHEN auth_rate_limits.window_end<=now() THEN 1 ELSE LEAST(auth_rate_limits.attempts+1,11) END,
      window_end=CASE WHEN auth_rate_limits.window_end<=now() THEN now() + interval '15 minutes' ELSE auth_rate_limits.window_end END
      RETURNING attempts,GREATEST(1,CEIL(EXTRACT(EPOCH FROM window_end-now())))::integer AS retry_after_seconds`, [subjectHash]);
    if (attempts.rows[0]!.attempts > 10) return reply.header('Retry-After', String(attempts.rows[0]!.retry_after_seconds)).code(429)
      .send({ error: 'Too many login attempts. Try again later.' });
    // Serialize session creation with password/TOTP resets so old credentials
    // cannot issue a new session after a concurrent reset has committed.
    reply.header('Cache-Control', 'no-store');
    return transaction(async client => {
      const user = await client.query<{ id: string; email: string; role: Actor['role']; password_hash: string; totp_secret: string }>(
        `SELECT id,email,role,password_hash,totp_secret FROM users WHERE lower(email)=lower($1) AND is_active=true FOR UPDATE`, [input.email]);
      const found = user.rows[0];
      // Password check still runs for unknown users to reduce account enumeration by timing.
      const fallbackHash = 'scrypt:00000000000000000000000000000000:' + '0'.repeat(128);
      const passwordOk = await verifyPassword(input.password, found?.password_hash ?? fallbackHash);
      if (!found || !passwordOk || !verifyTotp(found.totp_secret, input.totp)) throw new ApiError(401, 'Invalid credentials');
      await client.query('DELETE FROM auth_rate_limits WHERE subject_hash=$1', [subjectHash]);
      const token = randomToken();
      await client.query('INSERT INTO sessions (user_id,token_hash,expires_at) VALUES ($1,$2,now() + interval \'8 hours\')', [found.id, tokenHash(token)]);
      return { token, expiresInSeconds: 28800, user: { id: found.id, email: found.email, role: found.role } };
    });
  });

  app.get('/v1/auth/me', async (request) => ({ user: await actor(request) }));
  app.post('/v1/auth/logout', async (request) => {
    await actor(request);
    await pool.query('DELETE FROM sessions WHERE token_hash=$1', [tokenHash(request.headers.authorization!.slice(7))]);
    return { ok: true };
  });

  app.get('/v1/admin/hotels', async (request) => {
    await actor(request, 'admin');
    const result = await pool.query('SELECT id,slug,name_ar AS "nameAr",name_en AS "nameEn",name_tr AS "nameTr",city,is_active AS "isActive" FROM hotels ORDER BY created_at');
    return { hotels: result.rows };
  });

  app.post('/v1/admin/hotels', async (request, reply) => {
    const user = await actor(request, 'admin');
    const input = parse(z.object({ slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80), ...names, city: z.enum(['makkah', 'madinah']) }), request.body);
    const result = await transaction(async (client) => {
      const created = await client.query<{ id: string }>(
        'INSERT INTO hotels (slug,name_ar,name_en,name_tr,city) VALUES ($1,$2,$3,$4,$5) RETURNING id',
        [input.slug, input.nameAr, input.nameEn, input.nameTr, input.city]);
      await audit(client, user.id, 'hotel.create', 'hotel', created.rows[0]!.id, { slug: input.slug });
      return created.rows[0]!;
    });
    return reply.code(201).send(result);
  });

  app.patch('/v1/admin/hotels/:hotelId', async (request) => {
    const user = await actor(request, 'admin');
    const { hotelId } = parse(z.object({ hotelId: uuid }), request.params);
    const input = parse(z.object({ ...names, slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80), city: z.enum(['makkah','madinah']), isActive: z.boolean() }).partial().refine(value => Object.keys(value).length > 0, 'Provide a field to update'), request.body);
    return transaction(async (client) => {
      const changed = await client.query(`UPDATE hotels SET is_active=COALESCE($2,is_active),name_ar=COALESCE($3,name_ar),
        name_en=COALESCE($4,name_en),name_tr=COALESCE($5,name_tr),slug=COALESCE($6,slug),city=COALESCE($7,city)
        WHERE id=$1 RETURNING id,is_active AS "isActive",name_ar AS "nameAr",name_en AS "nameEn",name_tr AS "nameTr",slug,city`,
      [hotelId, input.isActive ?? null, input.nameAr ?? null, input.nameEn ?? null, input.nameTr ?? null, input.slug ?? null, input.city ?? null]);
      if (!changed.rowCount) throw new ApiError(404, 'Hotel not found');
      await audit(client, user.id, 'hotel.update', 'hotel', hotelId, input);
      return changed.rows[0];
    });
  });

  app.post('/v1/admin/hotels/:hotelId/room-types', async (request, reply) => {
    const user = await actor(request, 'admin');
    const { hotelId } = parse(z.object({ hotelId: uuid }), request.params);
    const input = parse(z.object({ ...names, maxGuests: z.number().int().min(1).max(20) }), request.body);
    const result = await transaction(async (client) => {
      const created = await client.query<{ id: string }>(
        'INSERT INTO room_types (hotel_id,name_ar,name_en,name_tr,max_guests) VALUES ($1,$2,$3,$4,$5) RETURNING id',
        [hotelId, input.nameAr, input.nameEn, input.nameTr, input.maxGuests]);
      await audit(client, user.id, 'room_type.create', 'room_type', created.rows[0]!.id, { hotelId });
      return created.rows[0]!;
    });
    return reply.code(201).send(result);
  });

  app.get('/v1/admin/hotels/:hotelId/room-types', async (request) => {
    await actor(request, 'admin');
    const { hotelId } = parse(z.object({ hotelId: uuid }), request.params);
    const result = await pool.query(`SELECT id,name_ar AS "nameAr",name_en AS "nameEn",name_tr AS "nameTr",
      max_guests AS "maxGuests",is_active AS "isActive" FROM room_types WHERE hotel_id=$1 ORDER BY created_at,id`, [hotelId]);
    return { roomTypes: result.rows };
  });

  app.patch('/v1/admin/room-types/:roomTypeId', async (request) => {
    const user = await actor(request, 'admin');
    const { roomTypeId } = parse(z.object({ roomTypeId: uuid }), request.params);
    const input = parse(z.object({ ...names, maxGuests: z.number().int().min(1).max(20), isActive: z.boolean() }).partial().refine(value => Object.keys(value).length > 0, 'Provide a field to update'), request.body);
    return transaction(async (client) => {
      const changed = await client.query(`UPDATE room_types SET is_active=COALESCE($2,is_active),name_ar=COALESCE($3,name_ar),
        name_en=COALESCE($4,name_en),name_tr=COALESCE($5,name_tr),max_guests=COALESCE($6,max_guests)
        WHERE id=$1 RETURNING id,is_active AS "isActive",name_ar AS "nameAr",name_en AS "nameEn",name_tr AS "nameTr",max_guests AS "maxGuests"`,
      [roomTypeId, input.isActive ?? null, input.nameAr ?? null, input.nameEn ?? null, input.nameTr ?? null, input.maxGuests ?? null]);
      if (!changed.rowCount) throw new ApiError(404, 'Room type not found');
      await audit(client, user.id, 'room_type.update', 'room_type', roomTypeId, input);
      return changed.rows[0];
    });
  });

  app.put('/v1/admin/room-types/:roomTypeId/inventory/:stayDate', async (request) => {
    const user = await actor(request, 'admin');
    const { roomTypeId, stayDate } = parse(z.object({ roomTypeId: uuid, stayDate: date }), request.params);
    const { allotment, priceHalalas } = parse(z.object({ allotment: z.number().int().min(0).max(10000), priceHalalas: z.number().int().min(0).max(1_000_000_000) }), request.body);
    return setInventory(user.id, roomTypeId, stayDate, allotment, priceHalalas);
  });

  app.get('/v1/admin/hotels/:hotelId/inventory', async (request) => {
    await actor(request, 'admin');
    const { hotelId } = parse(z.object({ hotelId: uuid }), request.params);
    const { from, to } = parse(z.object({ from: date, to: date }), request.query);
    return hotelCalendar(hotelId, from, to, true);
  });

  app.get('/v1/admin/bookings', async (request) => {
    await actor(request, 'admin');
    const { from, to, hotelId, status, limit, offset } = parse(z.object({
      from: date, to: date, hotelId: uuid.optional(),
      ...pageFields,
      status: z.enum(['confirmed', 'checked_in', 'checked_out', 'no_show']).optional()
    }), request.query);
    return adminBookings(from, to, hotelId, status, { limit, offset });
  });

  app.post('/v1/auth/password', async (request, reply) => {
    const user = await actor(request);
    const limit = await consumePublicRateLimit('admin_login', request.ip, 20, 15 * 60);
    if (!limit.allowed) return reply.header('Retry-After', String(limit.retryAfterSeconds)).code(429).send({ error: 'Too many authentication attempts. Please try again later.' });
    const accountLimit = await consumePublicRateLimit('credential_reauth', user.id, 10, 15 * 60);
    if (!accountLimit.allowed) return reply.header('Retry-After', String(accountLimit.retryAfterSeconds)).code(429).send({ error: 'Too many credential changes. Please try again later.' });
    const input = parse(z.object({ currentPassword: z.string().min(1).max(200), totp: z.string().regex(/^\d{6}$/), newPassword: z.string().min(16).max(200) }), request.body);
    reply.header('Cache-Control', 'no-store');
    return changeAccountPassword(user.id, input.currentPassword, input.totp, input.newPassword);
  });

  app.put('/v1/admin/room-types/:roomTypeId/inventory', async request => {
    const user = await actor(request, 'admin');
    const { roomTypeId } = parse(z.object({ roomTypeId: uuid }), request.params);
    const input = parse(z.object({ from: date, to: date, allotment: z.number().int().min(0).max(10000), priceHalalas: z.number().int().min(0).max(1_000_000_000) }), request.body);
    return setInventoryRange(user.id, roomTypeId, input.from, input.to, input.allotment, input.priceHalalas);
  });

  app.get('/v1/admin/bookings/:bookingId', async request => {
    await actor(request, 'admin');
    const { bookingId } = parse(z.object({ bookingId: uuid }), request.params);
    return adminBookingDetail(bookingId);
  });
  app.get('/v1/admin/reports', async request => {
    await actor(request, 'admin');
    const { from, to, hotelId } = parse(z.object({ from: date, to: date, hotelId: uuid.optional() }), request.query);
    return adminReport(from, to, hotelId);
  });

  app.get('/v1/admin/customers', async request => {
    await actor(request, 'admin');
    const page = parse(z.object(pageFields), request.query);
    const result = await pool.query('SELECT id,email,is_active AS "isActive",created_at AS "createdAt" FROM customer_accounts ORDER BY created_at DESC,id DESC LIMIT $1 OFFSET $2', [page.limit + 1, page.offset]);
    return pageResult('customers', result.rows, page);
  });
  app.patch('/v1/admin/customers/:customerId', async request => {
    const user = await actor(request, 'admin');
    const { customerId } = parse(z.object({ customerId: uuid }), request.params);
    const { isActive } = parse(z.object({ isActive: z.boolean() }), request.body);
    return transaction(async client => {
      const identity = await client.query<{ email: string }>('SELECT email FROM customer_accounts WHERE id=$1', [customerId]);
      if (!identity.rows[0]) throw new ApiError(404, 'Customer not found');
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,5))', [identity.rows[0].email.toLowerCase()]);
      const changed = await client.query<{ email: string }>('UPDATE customer_accounts SET is_active=$2 WHERE id=$1 RETURNING id,email', [customerId, isActive]);
      if (!changed.rowCount) throw new ApiError(404, 'Customer not found');
      if (!isActive) {
        await client.query('DELETE FROM customer_sessions WHERE customer_id=$1', [customerId]);
        await client.query('UPDATE customer_access_challenges SET consumed_at=now() WHERE email=lower($1) AND consumed_at IS NULL', [changed.rows[0]!.email]);
        await client.query(`UPDATE email_outbox SET state='failed',encrypted_payload=NULL,lease_token=NULL,last_error_code='ACCOUNT_DISABLED'
          WHERE kind='customer_access' AND recipient=lower($1) AND state<>'sent'`, [changed.rows[0]!.email]);
      }
      await audit(client, user.id, 'customer.active', 'customer', customerId, { isActive });
      return { id: customerId, isActive };
    });
  });

  app.post('/v1/admin/staff/:staffId/reset-credentials', async (request, reply) => {
    const user = await actor(request, 'admin');
    const limit = await consumePublicRateLimit('admin_login', request.ip, 20, 15 * 60);
    if (!limit.allowed) return reply.header('Retry-After', String(limit.retryAfterSeconds)).code(429).send({ error: 'Too many authentication attempts. Please try again later.' });
    const accountLimit = await consumePublicRateLimit('credential_reauth', user.id, 10, 15 * 60);
    if (!accountLimit.allowed) return reply.header('Retry-After', String(accountLimit.retryAfterSeconds)).code(429).send({ error: 'Too many credential changes. Please try again later.' });
    const { staffId } = parse(z.object({ staffId: uuid }), request.params);
    const input = parse(z.object({ adminPassword: z.string().min(1).max(200), adminTotp: z.string().regex(/^\d{6}$/), newPassword: z.string().min(16).max(200), resetTotp: z.boolean().default(false), note: z.string().trim().min(5).max(2000) }), request.body);
    reply.header('Cache-Control', 'no-store');
    return resetStaffCredentials({ ...input, adminId: user.id, staffId });
  });

  app.post('/v1/admin/staff', async (request, reply) => {
    const user = await actor(request, 'admin');
    const input = parse(z.object({ email: z.email().max(254), password: z.string().min(16).max(200), hotelIds: z.array(uuid).min(1).max(20) }), request.body);
    const secret = newTotpSecret();
    const passwordHash = await hashPassword(input.password);
    const created = await transaction(async (client) => {
      const result = await client.query<{ id: string }>(
        `INSERT INTO users (email,password_hash,role,totp_secret) VALUES ($1,$2,'hotel_staff',$3) RETURNING id`,
        [input.email, passwordHash, secret]);
      for (const hotelId of new Set(input.hotelIds)) await client.query('INSERT INTO user_hotel_assignments (user_id,hotel_id) VALUES ($1,$2)', [result.rows[0]!.id, hotelId]);
      await audit(client, user.id, 'staff.create', 'user', result.rows[0]!.id, { hotelIds: input.hotelIds });
      return result.rows[0]!;
    });
    return reply.code(201).send({ ...created, totpSecret: secret, warning: 'Show this secret to staff securely once; it will not be returned again.' });
  });

  app.get('/v1/admin/staff', async (request) => {
    await actor(request, 'admin');
    const page = parse(z.object(pageFields), request.query);
    const result = await pool.query(`SELECT u.id,u.email,u.is_active AS "isActive",u.created_at AS "createdAt",
      COALESCE(array_agg(a.hotel_id) FILTER (WHERE a.hotel_id IS NOT NULL),'{}') AS "hotelIds"
      FROM users u LEFT JOIN user_hotel_assignments a ON a.user_id=u.id
      WHERE u.role='hotel_staff' GROUP BY u.id ORDER BY u.created_at DESC,u.id DESC LIMIT $1 OFFSET $2`, [page.limit + 1, page.offset]);
    return pageResult('staff', result.rows, page);
  });

  app.patch('/v1/admin/staff/:staffId', async (request) => {
    const user = await actor(request, 'admin');
    const { staffId } = parse(z.object({ staffId: uuid }), request.params);
    const { isActive } = parse(z.object({ isActive: z.boolean() }), request.body);
    return transaction(async (client) => {
      const changed = await client.query("UPDATE users SET is_active=$2 WHERE id=$1 AND role='hotel_staff' RETURNING id", [staffId, isActive]);
      if (!changed.rowCount) throw new ApiError(404, 'Staff account not found');
      if (!isActive) await client.query('DELETE FROM sessions WHERE user_id=$1', [staffId]);
      await audit(client, user.id, 'staff.active', 'user', staffId, { isActive });
      return { id: staffId, isActive };
    });
  });

  app.put('/v1/admin/staff/:staffId/hotels', async (request) => {
    const user = await actor(request, 'admin');
    const { staffId } = parse(z.object({ staffId: uuid }), request.params);
    const { hotelIds } = parse(z.object({ hotelIds: z.array(uuid).min(1).max(20) }), request.body);
    return transaction(async (client) => {
      const staff = await client.query("SELECT id FROM users WHERE id=$1 AND role='hotel_staff' FOR UPDATE", [staffId]);
      if (!staff.rowCount) throw new ApiError(404, 'Staff account not found');
      await client.query('DELETE FROM user_hotel_assignments WHERE user_id=$1', [staffId]);
      for (const hotelId of new Set(hotelIds)) await client.query('INSERT INTO user_hotel_assignments (user_id,hotel_id) VALUES ($1,$2)', [staffId, hotelId]);
      await audit(client, user.id, 'staff.assign_hotels', 'user', staffId, { hotelIds });
      return { id: staffId, hotelIds: [...new Set(hotelIds)] };
    });
  });

  app.get('/v1/admin/audit', async (request) => {
    await actor(request, 'admin');
    const page = parse(z.object({ ...pageFields, limit: pageFields.limit.default(50) }), request.query);
    const result = await pool.query(`SELECT a.id,a.action,a.target_type AS "targetType",a.target_id AS "targetId",
      a.details,a.created_at AS "createdAt",u.email AS "actorEmail"
      FROM audit_events a LEFT JOIN users u ON u.id=a.actor_user_id ORDER BY a.id DESC LIMIT $1 OFFSET $2`, [page.limit + 1, page.offset]);
    return pageResult('events', result.rows, page);
  });

  app.get('/v1/admin/support', async (request) => {
    await actor(request, 'admin');
    const { status, ...page } = parse(z.object({ ...pageFields, status: z.enum(['open','closed']).optional() }), request.query);
    const result = await pool.query(`SELECT t.id,t.booking_id AS "bookingId",t.status,t.created_at AS "createdAt",
      b.guest_name AS "guestName",b.guest_email AS "guestEmail",h.name_en AS "hotelName"
      FROM support_threads t JOIN bookings b ON b.id=t.booking_id
      JOIN room_types r ON r.id=b.room_type_id JOIN hotels h ON h.id=r.hotel_id
      WHERE ($3::text IS NULL OR t.status=$3)
      ORDER BY CASE WHEN t.status='open' THEN 0 ELSE 1 END,t.created_at DESC,t.id DESC LIMIT $1 OFFSET $2`, [page.limit + 1, page.offset, status ?? null]);
    return pageResult('threads', result.rows, page);
  });

  app.get('/v1/admin/payment-exceptions', async (request) => {
    await actor(request, 'admin');
    const { status, ...page } = parse(z.object({ ...pageFields, status: z.enum(['open','resolved']).optional() }), request.query);
    const result = await pool.query(`SELECT e.id,e.reason,e.status,e.created_at AS "createdAt",e.resolution_note AS "resolutionNote",
      c.id AS "checkoutId",c.guest_name AS "guestName",c.guest_email AS "guestEmail",p.provider_reference AS "paymentId",
      p.amount_halalas AS "amountHalalas" FROM payment_exceptions e JOIN checkout_sessions c ON c.id=e.checkout_id
      JOIN payment_attempts p ON p.id=e.payment_attempt_id WHERE ($3::text IS NULL OR e.status=$3)
      ORDER BY (e.status='open') DESC,e.created_at DESC,e.id DESC LIMIT $1 OFFSET $2`, [page.limit + 1, page.offset, status ?? null]);
    return pageResult('exceptions', result.rows, page);
  });
  app.post('/v1/admin/payment-exceptions/:exceptionId/resolve', async (request) => {
    const user = await actor(request, 'admin');
    const { exceptionId } = parse(z.object({ exceptionId: uuid }), request.params);
    const { note } = parse(z.object({ note: z.string().trim().min(10).max(2000) }), request.body);
    return transaction(async (client) => {
      const result = await client.query(`UPDATE payment_exceptions SET status='resolved',resolution_note=$2,resolved_by=$3,resolved_at=now()
        WHERE id=$1 AND status='open' RETURNING id`, [exceptionId, note, user.id]);
      if (!result.rowCount) throw new ApiError(404, 'Open exception not found');
      await audit(client, user.id, 'payment_exception.resolve', 'payment_exception', exceptionId, { note });
      return { id: exceptionId, status: 'resolved' };
    });
  });
  app.get('/v1/admin/settlements', async (request) => {
    await actor(request, 'admin');
    const { status, hotelId, ...page } = parse(z.object({ ...pageFields, status: z.enum(['pending','recorded','settled']).optional(), hotelId: uuid.optional() }), request.query);
    const result = await pool.query(`SELECT s.id,s.booking_id AS "bookingId",s.hotel_id AS "hotelId",h.name_en AS "hotelName",
      s.gross_halalas AS "grossHalalas",s.hotel_share_halalas AS "hotelShareHalalas",s.status,s.admin_note AS "adminNote"
      FROM hotel_settlement_entries s JOIN hotels h ON h.id=s.hotel_id WHERE ($3::text IS NULL OR s.status=$3) AND ($4::uuid IS NULL OR s.hotel_id=$4)
      ORDER BY s.created_at DESC,s.id DESC LIMIT $1 OFFSET $2`, [page.limit + 1, page.offset, status ?? null, hotelId ?? null]);
    return pageResult('settlements', result.rows, page);
  });
  app.patch('/v1/admin/settlements/:settlementId', async (request) => {
    const user = await actor(request, 'admin');
    const { settlementId } = parse(z.object({ settlementId: uuid }), request.params);
    const { hotelShareHalalas, status, note } = parse(z.object({ hotelShareHalalas: z.number().int().min(0).optional(), status: z.enum(['recorded','settled']), note: z.string().trim().min(5).max(2000) }), request.body);
    return transaction(async (client) => {
      const current = await client.query<{ gross_halalas: number; hotel_share_halalas: number | null; status: string }>(
        'SELECT gross_halalas,hotel_share_halalas,status FROM hotel_settlement_entries WHERE id=$1 FOR UPDATE', [settlementId]);
      const row = current.rows[0];
      if (!row) throw new ApiError(404, 'Settlement not found');
      const share = hotelShareHalalas ?? row.hotel_share_halalas;
      if (share === null || share > row.gross_halalas) throw new ApiError(400, 'Hotel share must be set and cannot exceed gross');
      if (row.status === 'settled') throw new ApiError(409, 'Settled entry is immutable');
      const result = await client.query(`UPDATE hotel_settlement_entries SET hotel_share_halalas=$2,status=$3,admin_note=$4,
        updated_by=$5,updated_at=now(),settled_at=CASE WHEN $3='settled' THEN now() ELSE NULL END WHERE id=$1
        RETURNING id,status`, [settlementId, share, status, note, user.id]);
      await audit(client, user.id, 'settlement.update', 'settlement', settlementId, { status, hotelShareHalalas: share, note });
      return result.rows[0];
    });
  });

  app.get('/v1/admin/support/:threadId', async (request) => {
    await actor(request, 'admin');
    const { threadId } = parse(z.object({ threadId: uuid }), request.params);
    const thread = await pool.query('SELECT id,booking_id AS "bookingId",status FROM support_threads WHERE id=$1', [threadId]);
    if (!thread.rows[0]) throw new ApiError(404, 'Support thread not found');
    const messages = await pool.query('SELECT id,sender_kind AS "senderKind",message,created_at AS "createdAt" FROM support_messages WHERE thread_id=$1 ORDER BY created_at', [threadId]);
    return { ...thread.rows[0], messages: messages.rows };
  });

  app.post('/v1/admin/support/:threadId/replies', async (request, reply) => {
    const user = await actor(request, 'admin');
    const { threadId } = parse(z.object({ threadId: uuid }), request.params);
    const { message } = parse(z.object({ message: z.string().trim().min(5).max(4000) }), request.body);
    const result = await transaction(async (client) => {
      const thread = await client.query("SELECT id FROM support_threads WHERE id=$1 AND status='open' FOR UPDATE", [threadId]);
      if (!thread.rowCount) throw new ApiError(404, 'Open support thread not found');
      const created = await client.query<{ id: string }>(
        "INSERT INTO support_messages (thread_id,sender_kind,sender_user_id,message) VALUES ($1,'admin',$2,$3) RETURNING id", [threadId, user.id, message]);
      await audit(client, user.id, 'support.reply', 'support_thread', threadId, {});
      const booking = await client.query<{ booking_id: string }>('SELECT booking_id FROM support_threads WHERE id=$1', [threadId]);
      await queueBookingNotice(client, booking.rows[0]!.booking_id, 'support_reply', created.rows[0]!.id);
      return created.rows[0]!;
    });
    return reply.code(201).send(result);
  });

  app.post('/v1/admin/support/:threadId/close', async (request) => {
    const user = await actor(request, 'admin');
    const { threadId } = parse(z.object({ threadId: uuid }), request.params);
    return transaction(async client => {
      const changed = await client.query("UPDATE support_threads SET status='closed' WHERE id=$1 AND status='open' RETURNING id", [threadId]);
      if (!changed.rowCount) throw new ApiError(404, 'Open support thread not found');
      await audit(client, user.id, 'support.close', 'support_thread', threadId, {});
      return { id: threadId, status: 'closed' };
    });
  });

  app.get('/v1/admin/notifications', async (request) => {
    await actor(request, 'admin');
    const { state, ...page } = parse(z.object({ ...pageFields, state: z.enum(['pending','sending','sent','failed']).optional() }), request.query);
    const result = await pool.query(`SELECT id,kind,recipient,state,attempts,last_error_code AS "lastErrorCode",
      available_at AS "availableAt",expires_at AS "expiresAt",sent_at AS "sentAt",created_at AS "createdAt"
      FROM email_outbox WHERE ($3::text IS NULL OR state=$3) ORDER BY created_at DESC,id DESC LIMIT $1 OFFSET $2`, [page.limit + 1, page.offset, state ?? null]);
    return pageResult('notifications', result.rows, page);
  });

  app.post('/v1/admin/notifications/:notificationId/retry', async (request) => {
    const user = await actor(request, 'admin');
    const { notificationId } = parse(z.object({ notificationId: uuid }), request.params);
    return transaction(async client => {
      const result = await client.query(`UPDATE email_outbox SET state='pending',attempts=0,available_at=now(),lease_token=NULL,last_error_code=NULL
        WHERE id=$1 AND state='failed' AND encrypted_payload IS NOT NULL AND (expires_at IS NULL OR expires_at>now()) RETURNING id`, [notificationId]);
      if (!result.rowCount) throw new ApiError(409, 'Notification is not eligible for retry');
      await audit(client, user.id, 'notification.retry', 'notification', notificationId, {});
      return { id: notificationId, state: 'pending' };
    });
  });

  app.get('/v1/staff/hotels', async (request) => {
    const user = await actor(request, 'hotel_staff');
    const result = await pool.query(`SELECT h.id,h.slug,h.name_ar AS "nameAr",h.name_en AS "nameEn",h.name_tr AS "nameTr",h.city
      FROM user_hotel_assignments a JOIN hotels h ON h.id=a.hotel_id WHERE a.user_id=$1 ORDER BY h.slug`, [user.id]);
    return { hotels: result.rows };
  });

  app.get('/v1/staff/hotels/:hotelId/room-types', async (request) => {
    const user = await actor(request, 'hotel_staff');
    const { hotelId } = parse(z.object({ hotelId: uuid }), request.params);
    await assigned(user.id, hotelId);
    const result = await pool.query(`SELECT id,name_ar AS "nameAr",name_en AS "nameEn",name_tr AS "nameTr",
      max_guests AS "maxGuests",is_active AS "isActive" FROM room_types WHERE hotel_id=$1 ORDER BY created_at,id`, [hotelId]);
    return { roomTypes: result.rows };
  });

  app.put('/v1/staff/hotels/:hotelId/room-types/:roomTypeId/blocks/:stayDate', async (request) => {
    const user = await actor(request, 'hotel_staff');
    const { hotelId, roomTypeId, stayDate } = parse(z.object({ hotelId: uuid, roomTypeId: uuid, stayDate: date }), request.params);
    await assigned(user.id, hotelId);
    const { blocked } = parse(z.object({ blocked: z.number().int().min(0).max(10000) }), request.body);
    return setStaffBlock(user.id, hotelId, roomTypeId, stayDate, blocked);
  });

  app.get('/v1/staff/hotels/:hotelId/inventory', async (request) => {
    const user = await actor(request, 'hotel_staff');
    const { hotelId } = parse(z.object({ hotelId: uuid }), request.params);
    await assigned(user.id, hotelId);
    const { from, to } = parse(z.object({ from: date, to: date }), request.query);
    return hotelCalendar(hotelId, from, to, false);
  });

  app.get('/v1/staff/hotels/:hotelId/stays', async (request) => {
    const user = await actor(request, 'hotel_staff');
    const { hotelId } = parse(z.object({ hotelId: uuid }), request.params);
    const { date: stayDate, kind, limit, offset } = parse(z.object({ date, kind: z.enum(['arrivals', 'departures']), ...pageFields }), request.query);
    return staffStays(user.id, hotelId, stayDate, kind, { limit, offset });
  });

  app.post('/v1/staff/hotels/:hotelId/bookings/:bookingId/:action', async (request) => {
    const user = await actor(request, 'hotel_staff');
    const { hotelId, bookingId, action } = parse(z.object({ hotelId: uuid, bookingId: uuid, action: z.enum(['check-in', 'check-out', 'no-show']) }), request.params);
    return changeStayStatus(user.id, hotelId, bookingId, action);
  });

  if (!isProduction) {
    app.get('/v1/dev/status', async () => ({ paymentMode: 'mock-only', note: 'No card payments are processed. Mock confirmation requires a server-only development key.' }));
    app.post('/v1/dev/mock-payments', async (request, reply) => {
      const input = parse(z.object({ holdId: uuid, guestName: z.string().trim().min(2).max(150), guestEmail: z.email().max(254), guestPhone: z.string().trim().min(7).max(30) }), request.body);
      const idempotencyKey = request.headers['idempotency-key'];
      if (typeof idempotencyKey !== 'string' || idempotencyKey.length < 16 || idempotencyKey.length > 128) throw new ApiError(400, 'Idempotency-Key header must be 16–128 characters');
      const devKey = request.headers['x-dev-mock-payment-key'];
      const result = await mockConfirm({ ...input, idempotencyKey, devKey: typeof devKey === 'string' ? devKey : undefined });
      return reply.code(result.reused ? 200 : 201).send(result);
    });
  }
  return app;
}
