import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { checkoutStatus, createCheckout, fetchMoyasarPayment, paymentMode, reconcilePayment, verifyCheckoutClient } from '../checkout.js';
import { consumePublicRateLimit } from '../rate-limit.js';
import { customerIdentity } from '../customer-accounts.js';
import { parse, uuid } from '../http/validation.js';

export function registerCheckoutRoutes(app: FastifyInstance): void {
  app.get('/v1/checkout/config', async () => ({ mode: paymentMode() }));

  app.post('/v1/checkout-sessions', async (request, reply) => {
    const rateLimit = await consumePublicRateLimit('checkout_session', request.ip, 12, 60 * 60);
    if (!rateLimit.allowed) return reply.header('Retry-After', String(rateLimit.retryAfterSeconds)).code(429).send({ error: 'Too many checkout attempts. Please wait before trying again.' });
    const input = parse(z.object({ holdId: uuid, guestName: z.string().trim().min(2).max(150), guestEmail: z.email().max(254), guestPhone: z.string().trim().min(7).max(30), language: z.enum(['ar','en','tr']).optional() }), request.body);
    const customer = request.headers.authorization ? await customerIdentity(request.headers.authorization) : undefined;
    if (customer && customer.email.toLowerCase() !== input.guestEmail.trim().toLowerCase()) throw new ApiError(400, 'Use the signed-in customer email for this booking');
    const idempotencyKey = request.headers['idempotency-key'];
    if (typeof idempotencyKey !== 'string' || idempotencyKey.length < 16 || idempotencyKey.length > 128) throw new ApiError(400, 'Idempotency-Key header must be 16–128 characters');
    const checkout = await createCheckout({ ...input, idempotencyKey, customerId: customer?.id });
    return reply.code(checkout.reused ? 200 : 201).send(checkout);
  });

  app.get('/v1/checkout-sessions/:checkoutId', async (request) => {
    const { checkoutId } = parse(z.object({ checkoutId: uuid }), request.params);
    return checkoutStatus(checkoutId, request.headers['x-checkout-token'] as string | undefined);
  });

  app.post('/v1/checkout-sessions/:checkoutId/confirm', async (request, reply) => {
    if (paymentMode() !== 'moyasar') throw new ApiError(503, 'Moyasar is not configured');
    const { checkoutId } = parse(z.object({ checkoutId: uuid }), request.params);
    const { paymentId } = parse(z.object({ paymentId: z.string().uuid() }), request.body);
    await verifyCheckoutClient(checkoutId, request.headers['x-checkout-token'] as string | undefined);
    const limit = await consumePublicRateLimit('payment_verify', request.ip, 60, 60 * 60);
    if (!limit.allowed) return reply.header('Retry-After', String(limit.retryAfterSeconds)).code(429).send({ error: 'Too many payment verification attempts. Please try again later.' });
    const payment = await fetchMoyasarPayment(paymentId);
    return reconcilePayment(checkoutId, payment);
  });
}
