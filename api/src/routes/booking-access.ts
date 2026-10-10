import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { consumePublicRateLimit } from '../rate-limit.js';
import { requestBookingRecovery, recoverBookingAccess } from '../booking-recovery.js';
import { parse, uuid } from '../http/validation.js';

export function registerBookingAccessRoutes(app: FastifyInstance): void {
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
}
