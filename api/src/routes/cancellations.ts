import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { customerCancellations, requestCancellation, withdrawCancellation, decideCancellation } from '../cancellations.js';
import { consumePublicRateLimit } from '../rate-limit.js';
import { actor } from '../http/authentication.js';
import { parse, uuid } from '../http/validation.js';
import { pool } from '../db.js';
import { pageFields, pageResult } from '../pagination.js';

export function registerCancellationRoutes(app: FastifyInstance): void {
  app.get('/v1/bookings/:bookingId/cancellations', async request => {
    const { bookingId } = parse(z.object({ bookingId: uuid }), request.params);
    return customerCancellations(bookingId, request.headers.authorization);
  });
  app.post('/v1/bookings/:bookingId/cancellations', async (request, reply) => {
    const limit = await consumePublicRateLimit('cancellation_request', request.ip, 12, 3600);
    if (!limit.allowed) return reply.header('Retry-After', String(limit.retryAfterSeconds)).code(429).send({ error: 'Too many cancellation requests. Please try again later.' });
    const { bookingId } = parse(z.object({ bookingId: uuid }), request.params);
    const { reason } = parse(z.object({ reason: z.string().trim().min(5).max(2000) }).strict(), request.body);
    const key = parse(uuid, request.headers['idempotency-key']);
    const result = await requestCancellation(bookingId, request.headers.authorization, reason, key);
    return reply.code(result.reused ? 200 : 201).send(result);
  });
  app.post('/v1/bookings/:bookingId/cancellations/:requestId/withdraw', async request => {
    const { bookingId, requestId } = parse(z.object({ bookingId: uuid, requestId: uuid }), request.params);
    return withdrawCancellation(bookingId, requestId, request.headers.authorization);
  });
  app.get('/v1/admin/cancellations', async request => {
    await actor(request, 'admin');
    const { status, hotelId, ...page } = parse(z.object({ ...pageFields, status: z.enum(['pending','approved','declined','withdrawn']).optional(), hotelId: uuid.optional() }), request.query);
    const result = await pool.query(`SELECT c.id,c.booking_id AS "bookingId",c.reason,c.status,c.decision_note AS "decisionNote",c.created_at AS "createdAt",c.decided_at AS "decidedAt",
      b.status AS "bookingStatus",b.guest_name AS "guestName",b.check_in::text AS "checkIn",b.check_out::text AS "checkOut",b.total_halalas AS "totalHalalas",h.name_ar AS "hotelNameAr",h.name_en AS "hotelNameEn"
      FROM cancellation_requests c JOIN bookings b ON b.id=c.booking_id JOIN room_types r ON r.id=b.room_type_id JOIN hotels h ON h.id=r.hotel_id
      WHERE ($3::text IS NULL OR c.status=$3) AND ($4::uuid IS NULL OR h.id=$4) ORDER BY c.created_at DESC,c.id DESC LIMIT $1 OFFSET $2`, [page.limit + 1, page.offset, status ?? null, hotelId ?? null]);
    return pageResult('requests', result.rows, page);
  });
  app.post('/v1/admin/cancellations/:requestId/decision', async (request, reply) => {
    const user = await actor(request, 'admin');
    const limit = await consumePublicRateLimit('credential_reauth', user.id, 10, 900);
    if (!limit.allowed) return reply.header('Retry-After', String(limit.retryAfterSeconds)).code(429).send({ error: 'Too many authentication attempts. Please try again later.' });
    const { requestId } = parse(z.object({ requestId: uuid }), request.params);
    const input = parse(z.object({ status: z.enum(['approved','declined']), note: z.string().trim().min(5).max(2000), adminPassword: z.string().min(1).max(200), adminTotp: z.string().regex(/^\d{6}$/).optional() }).strict(), request.body);
    return decideCancellation({ ...input, requestId, adminId: user.id });
  });
}
