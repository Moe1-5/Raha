import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { customerIdentity } from '../customer-accounts.js';
import { changeCustomerPassword, completePasswordReset, requestPasswordReset } from '../customer-security.js';
import { parse, uuid } from '../http/validation.js';
import { consumePublicRateLimit } from '../rate-limit.js';

export function registerCustomerSecurityRoutes(app: FastifyInstance) {
  app.post('/v1/access/password-reset', async (request, reply) => {
    const { email } = parse(z.object({ email: z.email().max(254) }).strict(), request.body);
    const limit = await consumePublicRateLimit('customer_access_request', `password-reset:${request.ip}`, 5, 900);
    if (!limit.allowed) return reply.header('Retry-After', String(limit.retryAfterSeconds)).code(429).send({ error: 'Too many password recovery requests. Please try again later.' });
    return reply.code(202).send(await requestPasswordReset(email));
  });
  app.post('/v1/access/password-reset/verify', async (request, reply) => {
    const input = parse(z.object({ challengeId: uuid, code: z.string().regex(/^\d{8}$/), password: z.string().min(16).max(200) }).strict(), request.body);
    const limit = await consumePublicRateLimit('customer_access_verify', `password-reset:${request.ip}`, 20, 900);
    if (!limit.allowed) return reply.header('Retry-After', String(limit.retryAfterSeconds)).code(429).send({ error: 'Too many password recovery attempts. Please try again later.' });
    return completePasswordReset(input.challengeId, input.code, input.password);
  });
  app.post('/v1/customer/password', async (request, reply) => {
    const customer = await customerIdentity(request.headers.authorization);
    const input = parse(z.object({ currentPassword: z.string().min(1).max(200), newPassword: z.string().min(16).max(200) }).strict(), request.body);
    const limit = await consumePublicRateLimit('credential_reauth', `customer:${customer.id}`, 5, 900);
    if (!limit.allowed) return reply.header('Retry-After', String(limit.retryAfterSeconds)).code(429).send({ error: 'Too many credential changes. Please try again later.' });
    return changeCustomerPassword(customer.id, input.currentPassword, input.newPassword);
  });
}
