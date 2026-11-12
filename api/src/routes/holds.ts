import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { createHold } from '../inventory.js';
import { consumePublicRateLimit } from '../rate-limit.js';
import { parse, uuid, date } from '../http/validation.js';
import { discountCode } from '../discounts.js';

export function registerHoldsRoutes(app: FastifyInstance): void {
  app.post('/v1/holds', async (request, reply) => {
    const rateLimit = await consumePublicRateLimit('booking_hold', request.ip, 30, 15 * 60);
    if (!rateLimit.allowed) return reply.header('Retry-After', String(rateLimit.retryAfterSeconds)).code(429).send({ error: 'Too many booking attempts. Please wait before trying again.' });
    const input = parse(z.object({ roomTypeId: uuid, checkIn: date, checkOut: date, rooms: z.number().int().min(1).max(10), guests: z.number().int().min(1).max(50),discountCode:discountCode.optional() }).strict(), request.body);
    const idempotencyKey = request.headers['idempotency-key'];
    if (typeof idempotencyKey !== 'string' || idempotencyKey.length < 16 || idempotencyKey.length > 128) throw new ApiError(400, 'Idempotency-Key header must be 16–128 characters');
    const hold = await createHold({ ...input, idempotencyKey });
    return reply.code(hold.reused ? 200 : 201).send(hold);
  });
}
