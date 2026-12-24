import type { FastifyInstance, FastifyRequest } from 'fastify';
import { confirmHotelCheckIn, reviewHotelCheckIn } from '../hotel-check-in.js';
import { consumePublicRateLimit } from '../rate-limit.js';
import { ApiError } from '../errors.js';

export function registerHotelCheckInRoutes(app: FastifyInstance) {
  async function token(request: FastifyRequest) {
    const limit = await consumePublicRateLimit('hotel_check_in', request.ip, 120, 3600);
    if (!limit.allowed) throw new ApiError(429, 'Too many check-in link requests. Please try again later.');
    const value = request.headers['x-hotel-check-in-token'];
    return typeof value === 'string' ? value : undefined;
  }
  app.get('/v1/hotel-check-in', async (request, reply) => {
    reply.header('Cache-Control', 'no-store').header('Referrer-Policy', 'no-referrer');
    return reviewHotelCheckIn(await token(request));
  });
  app.post('/v1/hotel-check-in', async (request, reply) => {
    reply.header('Cache-Control', 'no-store').header('Referrer-Policy', 'no-referrer');
    return confirmHotelCheckIn(await token(request));
  });
}
