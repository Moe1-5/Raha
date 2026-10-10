import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { createSupportMessage, customerBooking, replyToSupportThread, supportThreadForCustomer, supportThreadsForCustomer } from '../bookings.js';
import { consumePublicRateLimit } from '../rate-limit.js';
import { parse, uuid } from '../http/validation.js';

export function registerBookingsRoutes(app: FastifyInstance): void {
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
}
