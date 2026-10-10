import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool, transaction } from '../../db.js';
import { ApiError } from '../../errors.js';
import { audit } from '../../inventory.js';
import { pageFields, pageResult } from '../../pagination.js';
import { parse, uuid } from '../../http/validation.js';
import { actor } from '../../http/authentication.js';

export function registerAdminNotificationsRoutes(app: FastifyInstance): void {
  app.get('/v1/admin/notifications', async (request) => {
    await actor(request, 'admin');
    const { state, ...page } = parse(z.object({ ...pageFields, state: z.enum(['pending','sending','sent','failed']).optional() }), request.query);
    const result = await pool.query(`SELECT e.id,e.kind,e.recipient,e.state,e.attempts,e.last_error_code AS "lastErrorCode",
      e.available_at AS "availableAt",e.expires_at AS "expiresAt",e.sent_at AS "sentAt",e.created_at AS "createdAt",
      e.booking_id AS "bookingId",e.support_thread_id AS "supportThreadId",b.guest_name AS "guestName",
      b.check_in::text AS "checkIn",b.check_out::text AS "checkOut",h.name_ar AS "hotelNameAr",h.name_en AS "hotelNameEn",
      (e.state='failed' AND e.encrypted_payload IS NOT NULL AND (e.expires_at IS NULL OR e.expires_at>now())) AS "canRetry"
      FROM email_outbox e LEFT JOIN bookings b ON b.id=e.booking_id
      LEFT JOIN room_types r ON r.id=b.room_type_id LEFT JOIN hotels h ON h.id=r.hotel_id
      WHERE ($3::text IS NULL OR e.state=$3) ORDER BY e.created_at DESC,e.id DESC LIMIT $1 OFFSET $2`, [page.limit + 1, page.offset, state ?? null]);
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
}
