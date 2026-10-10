import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { adminBookings, adminBookingDetail } from '../../operations.js';
import { pageFields } from '../../pagination.js';
import { parse, uuid, date } from '../../http/validation.js';
import { actor } from '../../http/authentication.js';

export function registerAdminBookingsRoutes(app: FastifyInstance): void {
  app.get('/v1/admin/bookings', async (request) => {
    await actor(request, 'admin');
    const { from, to, hotelId, status, limit, offset } = parse(z.object({
      from: date, to: date, hotelId: uuid.optional(),
      ...pageFields,
      status: z.enum(['confirmed', 'checked_in', 'checked_out', 'no_show', 'cancelled']).optional()
    }), request.query);
    return adminBookings(from, to, hotelId, status, { limit, offset });
  });

  app.get('/v1/admin/bookings/:bookingId', async request => {
    await actor(request, 'admin');
    const { bookingId } = parse(z.object({ bookingId: uuid }), request.params);
    return adminBookingDetail(bookingId);
  });
}
