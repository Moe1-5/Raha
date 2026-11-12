import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool } from '../db.js';
import { availability } from '../inventory.js';
import { parse, uuid, date } from '../http/validation.js';
import { discountCode } from '../discounts.js';
import { consumePublicRateLimit } from '../rate-limit.js';

export function registerHotelsRoutes(app: FastifyInstance): void {
  app.get('/v1/hotel-content', async () => {
    const result = await pool.query(`SELECT h.id,h.slug,h.name_ar AS "nameAr",h.name_en AS "nameEn",h.name_tr AS "nameTr",h.city,h.content,
      c.name_ar AS "cityNameAr",c.name_en AS "cityNameEn",c.name_tr AS "cityNameTr"
      FROM hotels h JOIN cities c ON c.slug=h.city WHERE h.is_published=true ORDER BY h.created_at,h.id`);
    return { hotels: result.rows };
  });
  app.get('/v1/hotels', async () => {
    const result = await pool.query(
      `SELECT h.id,h.slug,h.name_ar AS "nameAr",h.name_en AS "nameEn",h.name_tr AS "nameTr",h.city,
        c.name_ar AS "cityNameAr",c.name_en AS "cityNameEn",c.name_tr AS "cityNameTr",
        COALESCE(json_agg(json_build_object('id',r.id,'nameAr',r.name_ar,'nameEn',r.name_en,'nameTr',r.name_tr,'maxGuests',r.max_guests,'photos',r.photos)) FILTER (WHERE r.id IS NOT NULL), '[]') AS "roomTypes"
       FROM hotels h JOIN cities c ON c.slug=h.city LEFT JOIN room_types r ON r.hotel_id=h.id AND r.is_active=true
       WHERE h.is_active=true GROUP BY h.id,c.slug ORDER BY h.created_at`);
    return { hotels: result.rows };
  });

  app.get('/v1/availability', async (request,reply) => {
    const query = parse(z.object({ roomTypeId: uuid, checkIn: date, checkOut: date, rooms: z.coerce.number().int().min(1).max(10).default(1),discountCode:discountCode.optional() }), request.query);
    if(query.discountCode){const limit=await consumePublicRateLimit('booking_hold',request.ip,30,900);if(!limit.allowed)return reply.header('Retry-After',String(limit.retryAfterSeconds)).code(429).send({error:'Too many booking attempts. Please wait before trying again.'});}
    return availability(query.roomTypeId, query.checkIn, query.checkOut, query.rooms,query.discountCode);
  });
}
