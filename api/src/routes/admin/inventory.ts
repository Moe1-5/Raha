import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { setInventory, setInventoryRange } from '../../inventory.js';
import { hotelCalendar } from '../../operations.js';
import { parse, uuid, date } from '../../http/validation.js';
import { actor } from '../../http/authentication.js';

export function registerAdminInventoryRoutes(app: FastifyInstance): void {
  app.put('/v1/admin/room-types/:roomTypeId/inventory/:stayDate', async (request) => {
    const user = await actor(request, 'admin');
    const { roomTypeId, stayDate } = parse(z.object({ roomTypeId: uuid, stayDate: date }), request.params);
    const { allotment, priceHalalas } = parse(z.object({ allotment: z.number().int().min(0).max(10000), priceHalalas: z.number().int().min(0).max(1_000_000_000) }), request.body);
    return setInventory(user.id, roomTypeId, stayDate, allotment, priceHalalas);
  });

  app.get('/v1/admin/hotels/:hotelId/inventory', async (request) => {
    await actor(request, 'admin');
    const { hotelId } = parse(z.object({ hotelId: uuid }), request.params);
    const { from, to } = parse(z.object({ from: date, to: date }), request.query);
    return hotelCalendar(hotelId, from, to, true);
  });

  app.put('/v1/admin/room-types/:roomTypeId/inventory', async request => {
    const user = await actor(request, 'admin');
    const { roomTypeId } = parse(z.object({ roomTypeId: uuid }), request.params);
    const input = parse(z.object({ from: date, to: date, allotment: z.number().int().min(0).max(10000), priceHalalas: z.number().int().min(0).max(1_000_000_000) }), request.body);
    return setInventoryRange(user.id, roomTypeId, input.from, input.to, input.allotment, input.priceHalalas);
  });
}
