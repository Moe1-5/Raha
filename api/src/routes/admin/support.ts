import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool, transaction } from '../../db.js';
import { ApiError } from '../../errors.js';
import { audit } from '../../inventory.js';
import { queueBookingNotice } from '../../notifications.js';
import { pageFields, pageResult } from '../../pagination.js';
import { parse, uuid } from '../../http/validation.js';
import { actor } from '../../http/authentication.js';

export function registerAdminSupportRoutes(app: FastifyInstance): void {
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
}
