import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool } from '../../db.js';
import { actor } from '../../http/authentication.js';
import { parse, uuid } from '../../http/validation.js';
import { pageFields, pageResult } from '../../pagination.js';
import { consumePublicRateLimit } from '../../rate-limit.js';
import { createRefund, changeRefund, customerRefunds, cancellationRefundBlock } from '../../refunds.js';
import { financeSimulationEnabled } from '../../finance-security.js';

const credentials = { adminPassword: z.string().min(1).max(200), adminTotp: z.string().regex(/^\d{6}$/).optional() };
const note = z.string().trim().min(5).max(2000);

export function registerRefundRoutes(app: FastifyInstance) {
  app.get('/v1/admin/finance/config', async request => {
    await actor(request, 'admin');
    return { simulationEnabled: financeSimulationEnabled(), liveExecutionEnabled: false };
  });
  app.get('/v1/admin/refund-payments', async request => {
    await actor(request, 'admin');
    const { hotelId, ...page } = parse(z.object({ ...pageFields, hotelId: uuid.optional() }), request.query);
    const result = await pool.query(`SELECT p.id,p.provider,p.provider_reference AS reference,p.status,p.amount_halalas AS "amountHalalas",
      b.id AS "bookingId",coalesce(b.guest_name,c.guest_name) AS "guestName",h.name_ar AS "hotelNameAr",h.name_en AS "hotelNameEn",
      (b.funding_payment_attempt_id=p.id) AS "fundingPayment",
      CASE WHEN p.status='refunded' THEN p.amount_halalas ELSE coalesce(r.succeeded,0)::integer END AS "refundedHalalas",
      coalesce(r.reserved,0)::integer AS "reservedHalalas",
      greatest(0,p.amount_halalas-CASE WHEN p.status='refunded' THEN p.amount_halalas ELSE coalesce(r.succeeded,0) END-coalesce(r.reserved,0))::integer AS "refundableHalalas"
      FROM payment_attempts p JOIN booking_holds bh ON bh.id=p.hold_id JOIN room_types rt ON rt.id=bh.room_type_id JOIN hotels h ON h.id=rt.hotel_id
      LEFT JOIN bookings b ON b.hold_id=p.hold_id LEFT JOIN checkout_sessions c ON c.id=p.checkout_id
      LEFT JOIN LATERAL(SELECT sum(amount_halalas) FILTER(WHERE status='succeeded') AS succeeded,sum(amount_halalas) FILTER(WHERE status IN ('draft','uncertain')) AS reserved FROM payment_refunds WHERE payment_attempt_id=p.id) r ON true
      WHERE p.status IN ('paid','refunded') AND NOT (${cancellationRefundBlock})
      AND ($3::uuid IS NULL OR h.id=$3) ORDER BY p.created_at DESC,p.id DESC LIMIT $1 OFFSET $2`, [page.limit + 1, page.offset, hotelId ?? null]);
    return pageResult('payments', result.rows, page);
  });
  app.get('/v1/admin/refunds', async request => {
    await actor(request, 'admin');
    const { status, hotelId, ...page } = parse(z.object({ ...pageFields, status: z.enum(['draft','succeeded','uncertain','failed','voided']).optional(), hotelId: uuid.optional() }), request.query);
    const result = await pool.query(`SELECT f.id,f.payment_attempt_id AS "paymentAttemptId",f.amount_halalas AS "amountHalalas",f.reason,f.status,f.execution_mode AS "executionMode",f.reference,
      f.reconciliation_note AS "reconciliationNote",f.created_at AS "createdAt",p.provider,h.name_ar AS "hotelNameAr",h.name_en AS "hotelNameEn",
      (f.status='draft' AND (${cancellationRefundBlock})) AS "refundBlocked"
      FROM payment_refunds f JOIN payment_attempts p ON p.id=f.payment_attempt_id JOIN booking_holds bh ON bh.id=p.hold_id JOIN room_types rt ON rt.id=bh.room_type_id JOIN hotels h ON h.id=rt.hotel_id
      LEFT JOIN bookings b ON b.hold_id=p.hold_id
      WHERE ($3::text IS NULL OR f.status=$3) AND ($4::uuid IS NULL OR h.id=$4) ORDER BY f.created_at DESC,f.id DESC LIMIT $1 OFFSET $2`, [page.limit + 1, page.offset, status ?? null, hotelId ?? null]);
    return pageResult('refunds', result.rows, page);
  });
  app.post('/v1/admin/refunds', async (request, reply) => {
    const user = await actor(request, 'admin');
    const limit = await consumePublicRateLimit('credential_reauth', user.id, 10, 900);
    if (!limit.allowed) return reply.header('Retry-After', String(limit.retryAfterSeconds)).code(429).send({ error: 'Too many authentication attempts. Please try again later.' });
    const input = parse(z.object({ ...credentials, paymentAttemptId: uuid, amountHalalas: z.number().int().positive().max(2147483647), reason: note }).strict(), request.body);
    const result = await createRefund({ ...input, adminId: user.id, idempotencyKey: parse(uuid, request.headers['idempotency-key']) });
    return reply.code(result.reused ? 200 : 201).send(result);
  });
  app.post('/v1/admin/refunds/:refundId/action', async (request, reply) => {
    const user = await actor(request, 'admin');
    const limit = await consumePublicRateLimit('credential_reauth', user.id, 10, 900);
    if (!limit.allowed) return reply.header('Retry-After', String(limit.retryAfterSeconds)).code(429).send({ error: 'Too many authentication attempts. Please try again later.' });
    const { refundId } = parse(z.object({ refundId: uuid }), request.params);
    const input = parse(z.discriminatedUnion('action', [
      z.object({ ...credentials, action: z.literal('void') }).strict(),
      z.object({ ...credentials, action: z.literal('execute'), outcome: z.enum(['succeeded','uncertain','failed']) }).strict(),
      z.object({ ...credentials, action: z.literal('reconcile'), outcome: z.enum(['succeeded','failed']), reference: z.string().max(100), note }).strict(),
    ]), request.body);
    return changeRefund({ ...input, adminId: user.id, refundId });
  });
  app.get('/v1/bookings/:bookingId/refunds', async request => {
    const { bookingId } = parse(z.object({ bookingId: uuid }), request.params);
    return customerRefunds(bookingId, request.headers.authorization);
  });
}
