import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool } from '../db.js';
import { setStaffBlock } from '../inventory.js';
import { changeStayStatus, hotelCalendar, staffStays } from '../operations.js';
import { pageFields } from '../pagination.js';
import { parse, uuid, date } from '../http/validation.js';
import { actor, assigned } from '../http/authentication.js';

export function registerStaffRoutes(app: FastifyInstance): void {
  app.get('/v1/staff/hotels', async (request) => {
    const user = await actor(request, 'hotel_staff');
    const result = await pool.query(`SELECT h.id,h.slug,h.name_ar AS "nameAr",h.name_en AS "nameEn",h.name_tr AS "nameTr",h.city
      FROM user_hotel_assignments a JOIN hotels h ON h.id=a.hotel_id WHERE a.user_id=$1 ORDER BY h.slug`, [user.id]);
    return { hotels: result.rows };
  });

  app.get('/v1/staff/hotels/:hotelId/room-types', async (request) => {
    const user = await actor(request, 'hotel_staff');
    const { hotelId } = parse(z.object({ hotelId: uuid }), request.params);
    await assigned(user.id, hotelId);
    const result = await pool.query(`SELECT id,name_ar AS "nameAr",name_en AS "nameEn",name_tr AS "nameTr",
      max_guests AS "maxGuests",is_active AS "isActive" FROM room_types WHERE hotel_id=$1 ORDER BY created_at,id`, [hotelId]);
    return { roomTypes: result.rows };
  });

  app.put('/v1/staff/hotels/:hotelId/room-types/:roomTypeId/blocks/:stayDate', async (request) => {
    const user = await actor(request, 'hotel_staff');
    const { hotelId, roomTypeId, stayDate } = parse(z.object({ hotelId: uuid, roomTypeId: uuid, stayDate: date }), request.params);
    await assigned(user.id, hotelId);
    const { blocked } = parse(z.object({ blocked: z.number().int().min(0).max(10000) }), request.body);
    return setStaffBlock(user.id, hotelId, roomTypeId, stayDate, blocked);
  });

  app.get('/v1/staff/hotels/:hotelId/inventory', async (request) => {
    const user = await actor(request, 'hotel_staff');
    const { hotelId } = parse(z.object({ hotelId: uuid }), request.params);
    await assigned(user.id, hotelId);
    const { from, to } = parse(z.object({ from: date, to: date }), request.query);
    return hotelCalendar(hotelId, from, to, false);
  });

  app.get('/v1/staff/hotels/:hotelId/stays', async (request) => {
    const user = await actor(request, 'hotel_staff');
    const { hotelId } = parse(z.object({ hotelId: uuid }), request.params);
    const { date: stayDate, kind, limit, offset } = parse(z.object({ date, kind: z.enum(['arrivals', 'departures']), ...pageFields }), request.query);
    return staffStays(user.id, hotelId, stayDate, kind, { limit, offset });
  });

  app.post('/v1/staff/hotels/:hotelId/bookings/:bookingId/:action', async (request) => {
    const user = await actor(request, 'hotel_staff');
    const { hotelId, bookingId, action } = parse(z.object({ hotelId: uuid, bookingId: uuid, action: z.enum(['check-in', 'check-out', 'no-show']) }), request.params);
    return changeStayStatus(user.id, hotelId, bookingId, action);
  });
}
