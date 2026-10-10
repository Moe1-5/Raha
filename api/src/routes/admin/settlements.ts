import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool, transaction } from '../../db.js';
import { ApiError } from '../../errors.js';
import { audit } from '../../inventory.js';
import { pageFields, pageResult } from '../../pagination.js';
import { parse, uuid } from '../../http/validation.js';
import { actor } from '../../http/authentication.js';
import { refundTotals } from '../../refunds.js';
import { financeReauth } from '../../finance-security.js';
import { consumePublicRateLimit } from '../../rate-limit.js';

export function registerAdminSettlementsRoutes(app: FastifyInstance): void {
  app.get('/v1/admin/settlements', async (request) => {
    await actor(request, 'admin');
    const { status, hotelId, ...page } = parse(z.object({ ...pageFields, status: z.enum(['pending','recorded','settled']).optional(), hotelId: uuid.optional() }), request.query);
    const result = await pool.query(`SELECT s.id,s.booking_id AS "bookingId",s.hotel_id AS "hotelId",h.name_en AS "hotelName",
      s.gross_halalas AS "grossHalalas",s.hotel_share_halalas AS "hotelShareHalalas",s.status,s.admin_note AS "adminNote",s.settlement_mode AS "settlementMode",s.external_reference AS "externalReference",
      h.name_ar AS "hotelNameAr",b.status AS "bookingStatus",s.cancellation_reconciled_at AS "cancellationReconciledAt",
      coalesce(s.cancellation_reconciled_at>=b.cancelled_at,false) AS "cancellationReviewed",
      EXISTS(SELECT 1 FROM hotel_payout_items i WHERE i.settlement_id=s.id AND i.released_at IS NULL) AS "payoutReserved",
      EXISTS(SELECT 1 FROM cancellation_requests c WHERE c.booking_id=b.id AND c.status='pending') AS "cancellationPending",
      p.provider,(p.id IS NOT NULL AND p.hold_id=b.hold_id AND p.amount_halalas=b.total_halalas AND s.gross_halalas=b.total_halalas) AS "fundingKnown",
      coalesce(r.reserved,0)::integer AS "refundReservedHalalas",
      greatest(0,coalesce(p.amount_halalas,0)-CASE WHEN p.status='refunded' THEN p.amount_halalas ELSE coalesce(r.succeeded,0) END-coalesce(r.reserved,0))::integer AS "netHalalas"
      FROM hotel_settlement_entries s JOIN hotels h ON h.id=s.hotel_id JOIN bookings b ON b.id=s.booking_id LEFT JOIN payment_attempts p ON p.id=b.funding_payment_attempt_id
      LEFT JOIN LATERAL(SELECT sum(amount_halalas) FILTER(WHERE status='succeeded') AS succeeded,sum(amount_halalas) FILTER(WHERE status IN ('draft','uncertain')) AS reserved FROM payment_refunds WHERE payment_attempt_id=p.id) r ON true
      WHERE ($3::text IS NULL OR s.status=$3) AND ($4::uuid IS NULL OR s.hotel_id=$4)
      ORDER BY s.created_at DESC,s.id DESC LIMIT $1 OFFSET $2`, [page.limit + 1, page.offset, status ?? null, hotelId ?? null]);
    return pageResult('settlements', result.rows, page);
  });

  app.patch('/v1/admin/settlements/:settlementId', async (request, reply) => {
    const user = await actor(request, 'admin');
    const limit = await consumePublicRateLimit('credential_reauth',user.id,10,900);
    if (!limit.allowed) return reply.header('Retry-After',String(limit.retryAfterSeconds)).code(429).send({error:'Too many authentication attempts. Please try again later.'});
    const { settlementId } = parse(z.object({ settlementId: uuid }), request.params);
    const { hotelShareHalalas, status, note, adminPassword, adminTotp, externalReference, reconcileCancellation } = parse(z.object({
      hotelShareHalalas: z.number().int().min(0).max(2147483647).optional(),status:z.enum(['recorded','settled']),note:z.string().trim().min(5).max(2000),
      adminPassword:z.string().min(1).max(200),adminTotp:z.string().regex(/^\d{6}$/).optional(),externalReference:z.string().trim().min(5).max(100).optional(),reconcileCancellation:z.boolean().optional(),
    }).strict(),request.body);
    return transaction(async (client) => {
      await financeReauth(client,{adminId:user.id,adminPassword,adminTotp});
      // Booking first, matching cancellation decisions. A pending request must
      // not race a payout recording that was prepared from stale information.
      const booking = await client.query(`SELECT b.status,b.id,b.hold_id,b.funding_payment_attempt_id FROM bookings b JOIN hotel_settlement_entries s ON s.booking_id=b.id
        WHERE s.id=$1 FOR UPDATE OF b`, [settlementId]);
      const current = await client.query<{ gross_halalas: number; hotel_share_halalas: number | null; status: string }>(
        'SELECT gross_halalas,hotel_share_halalas,status FROM hotel_settlement_entries WHERE id=$1 FOR UPDATE', [settlementId]);
      const row = current.rows[0];
      if (!row) throw new ApiError(404, 'Settlement not found');
      const share = hotelShareHalalas ?? row.hotel_share_halalas;
      if (share === null || share > row.gross_halalas) throw new ApiError(400, 'Hotel share must be set and cannot exceed gross');
      if (row.status === 'settled') throw new ApiError(409, 'Settled entry is immutable');
      if ((await client.query('SELECT 1 FROM hotel_payout_items WHERE settlement_id=$1 AND released_at IS NULL',[settlementId])).rowCount) throw new ApiError(409,'Hotel share is reserved by a payout batch');
      if (status === 'settled' && !externalReference) throw new ApiError(400,'External settlement reference is required');
      if (status !== 'settled' && externalReference) throw new ApiError(400,'External reference requires a settled record');
      const payment = (await client.query('SELECT id,status,amount_halalas,hold_id FROM payment_attempts WHERE id=$1', [booking.rows[0]?.funding_payment_attempt_id])).rows[0];
      if (payment) {
        if (payment.hold_id !== booking.rows[0].hold_id || payment.amount_halalas !== row.gross_halalas) throw new ApiError(409, 'Booking funding is ambiguous; financial reconciliation is required');
        if (share > 0 && payment.status !== 'paid') throw new ApiError(409,'Payout blocked by payment or refund reconciliation');
        if (share > (await refundTotals(client, payment)).refundableHalalas) throw new ApiError(409, 'Hotel share exceeds payment balance after refunds');
      } else if (share > 0) {
        throw new ApiError(409, 'Booking funding is ambiguous; financial reconciliation is required');
      }
      const pending = await client.query("SELECT 1 FROM cancellation_requests c JOIN hotel_settlement_entries s ON s.booking_id=c.booking_id WHERE s.id=$1 AND c.status='pending'", [settlementId]);
      if ((pending.rowCount || (booking.rows[0]?.status === 'cancelled' && !reconcileCancellation)) && share > 0) throw new ApiError(409, 'Cancelled or cancellation-pending booking needs financial reconciliation before a hotel payout');
      if (reconcileCancellation && booking.rows[0]?.status !== 'cancelled') throw new ApiError(400,'Cancellation reconciliation requires a cancelled booking');
      if (externalReference) {
        await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,115))',[externalReference]);
        if ((await client.query('SELECT 1 FROM hotel_settlement_entries WHERE external_reference=$1',[externalReference])).rowCount) throw new ApiError(409,'External settlement reference is already recorded');
      }
      const result = await client.query(`UPDATE hotel_settlement_entries SET hotel_share_halalas=$2,status=$3,admin_note=$4,
        updated_by=$5,updated_at=now(),settled_at=CASE WHEN $3='settled' THEN now() ELSE NULL END,
        settlement_mode=CASE WHEN $3='settled' THEN 'external_record' ELSE NULL END,external_reference=$6,
        cancellation_reconciled_at=CASE WHEN $7 THEN clock_timestamp() ELSE cancellation_reconciled_at END WHERE id=$1
        RETURNING id,status`, [settlementId, share, status, note, user.id,externalReference??null,reconcileCancellation??false]);
      await audit(client, user.id, 'settlement.update', 'settlement', settlementId, { status, hotelShareHalalas: share, note });
      return result.rows[0];
    });
  });
}
