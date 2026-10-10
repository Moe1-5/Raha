import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { ApiError } from '../errors.js';
import { fetchMoyasarPayment, paymentMode, reconcilePayment, validWebhookSecret } from '../checkout.js';
import { parse, uuid } from '../http/validation.js';

export function registerWebhooksRoutes(app: FastifyInstance): void {
  app.post('/v1/webhooks/moyasar', async (request) => {
    if (paymentMode() !== 'moyasar') throw new ApiError(503, 'Moyasar is not configured');
    const event = parse(z.object({ id: z.string(), type: z.string(), secret_token: z.string(), live: z.boolean(), data: z.object({ id: z.string().uuid() }) }), request.body);
    if (!validWebhookSecret(event.secret_token)) throw new ApiError(401, 'Invalid webhook token');
    if (event.live !== (process.env.MOYASAR_LIVE === 'true')) throw new ApiError(409, 'Payment environment does not match');
    if (event.type !== 'payment_paid') return { ok: true, ignored: true };
    const payment = await fetchMoyasarPayment(event.data.id);
    const checkoutId = payment.metadata?.checkout_id;
    if (typeof checkoutId !== 'string' || !uuid.safeParse(checkoutId).success) throw new ApiError(409, 'Payment checkout reference missing');
    await reconcilePayment(checkoutId, payment);
    return { ok: true };
  });
}
