import type { FastifyInstance } from 'fastify';
import { allowedOrigins } from '../config.js';
import { ApiError } from '../errors.js';

export function registerSecurityHeaders(app: FastifyInstance): void {
  app.addHook('onRequest', async (request, reply) => {
    reply.header('Cache-Control', 'no-store').header('X-Content-Type-Options', 'nosniff').header('Referrer-Policy', 'no-referrer');
    const origin = request.headers.origin;
    if (!origin) return;
    if (!allowedOrigins.includes(origin)) throw new ApiError(403, 'Origin not allowed');
    reply.header('Access-Control-Allow-Origin', origin).header('Vary', 'Origin')
      .header('Access-Control-Allow-Headers', 'Authorization, Content-Type, Idempotency-Key, X-Checkout-Token, X-Booking-Token, X-Hotel-Check-In-Token')
      .header('Access-Control-Allow-Methods', 'GET, POST, PUT, PATCH, OPTIONS');
    if (request.method === 'OPTIONS') return reply.code(204).send();
  });
}
