import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { isProduction } from '../config.js';
import { ApiError } from '../errors.js';
import { mockConfirm } from '../bookings.js';
import { mockCheckoutPayment, paymentMode } from '../checkout.js';
import { parse, uuid } from '../http/validation.js';

export function registerDevelopmentRoutes(app: FastifyInstance): void {
  if (!isProduction) app.post('/v1/dev/checkout-sessions/:checkoutId/complete', async (request) => {
    const { checkoutId } = parse(z.object({ checkoutId: uuid }), request.params);
    return mockCheckoutPayment(checkoutId, request.headers['x-checkout-token'] as string | undefined);
  });

  if (!isProduction) {
    app.get('/v1/dev/status', async () => ({ paymentMode: 'mock-only', note: 'No card payments are processed. Mock confirmation requires a server-only development key.' }));
    app.post('/v1/dev/mock-payments', async (request, reply) => {
      const input = parse(z.object({ holdId: uuid, guestName: z.string().trim().min(2).max(150), guestEmail: z.email().max(254), guestPhone: z.string().trim().min(7).max(30) }), request.body);
      const idempotencyKey = request.headers['idempotency-key'];
      if (typeof idempotencyKey !== 'string' || idempotencyKey.length < 16 || idempotencyKey.length > 128) throw new ApiError(400, 'Idempotency-Key header must be 16–128 characters');
      const devKey = request.headers['x-dev-mock-payment-key'];
      const result = await mockConfirm({ ...input, idempotencyKey, devKey: typeof devKey === 'string' ? devKey : undefined });
      return reply.code(result.reused ? 200 : 201).send(result);
    });
  }
}
