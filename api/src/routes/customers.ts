import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool, transaction } from '../db.js';
import { audit } from '../inventory.js';
import { ApiError } from '../errors.js';
import { tokenHash } from '../security.js';
import { consumePublicRateLimit } from '../rate-limit.js';
import { customerIdentity, requestCustomerAccess, verifyCustomerAccess, claimGuestBooking } from '../customer-accounts.js';
import { pageFields, pageResult } from '../pagination.js';
import { parse, uuid } from '../http/validation.js';

export function registerCustomersRoutes(app: FastifyInstance): void {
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

  app.patch('/v1/customer/me', async request => {
    const customer = await customerIdentity(request.headers.authorization);
    const input = parse(z.object({ fullName: z.string().trim().min(2).max(150), phone: z.string().trim().min(5).max(40) }).strict(), request.body);
    return transaction(async client => {
      const changed = await client.query(`UPDATE customer_accounts SET full_name=$2,phone=$3 WHERE id=$1 AND is_active=true
        RETURNING id,email,full_name AS "fullName",phone`, [customer.id, input.fullName, input.phone]);
      if (!changed.rowCount) throw new ApiError(401, 'Invalid or expired customer session');
      await audit(client, null, 'customer.profile', 'customer', customer.id, { profileUpdated: true });
      return { customer: { ...changed.rows[0], role: 'customer' } };
    });
  });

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
}
