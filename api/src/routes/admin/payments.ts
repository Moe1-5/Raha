import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool, transaction } from '../../db.js';
import { ApiError } from '../../errors.js';
import { audit } from '../../inventory.js';
import { pageFields, pageResult } from '../../pagination.js';
import { parse, uuid } from '../../http/validation.js';
import { actor } from '../../http/authentication.js';

export function registerAdminPaymentsRoutes(app: FastifyInstance): void {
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
}
