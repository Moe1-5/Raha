import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { adminReport } from '../../operations.js';
import { parse, uuid, date } from '../../http/validation.js';
import { actor } from '../../http/authentication.js';

export function registerAdminReportsRoutes(app: FastifyInstance): void {
  app.get('/v1/admin/reports', async request => {
    await actor(request, 'admin');
    const { from, to, hotelId } = parse(z.object({ from: date, to: date, hotelId: uuid.optional() }), request.query);
    return adminReport(from, to, hotelId);
  });
}
