import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool, transaction } from '../../db.js';
import { ApiError } from '../../errors.js';
import { audit } from '../../inventory.js';
import { parse, uuid, names } from '../../http/validation.js';
import { actor } from '../../http/authentication.js';

export function registerAdminRoomTypesRoutes(app: FastifyInstance): void {
  app.post('/v1/admin/hotels/:hotelId/room-types', async (request, reply) => {
    const user = await actor(request, 'admin');
    const { hotelId } = parse(z.object({ hotelId: uuid }), request.params);
    const input = parse(z.object({ ...names, maxGuests: z.number().int().min(1).max(20) }), request.body);
    const result = await transaction(async (client) => {
      const created = await client.query<{ id: string }>(
        'INSERT INTO room_types (hotel_id,name_ar,name_en,name_tr,max_guests) VALUES ($1,$2,$3,$4,$5) RETURNING id',
        [hotelId, input.nameAr, input.nameEn, input.nameTr, input.maxGuests]);
      await audit(client, user.id, 'room_type.create', 'room_type', created.rows[0]!.id, { hotelId });
      return created.rows[0]!;
    });
    return reply.code(201).send(result);
  });

  app.get('/v1/admin/hotels/:hotelId/room-types', async (request) => {
    await actor(request, 'admin');
    const { hotelId } = parse(z.object({ hotelId: uuid }), request.params);
    const result = await pool.query(`SELECT id,name_ar AS "nameAr",name_en AS "nameEn",name_tr AS "nameTr",
      max_guests AS "maxGuests",is_active AS "isActive" FROM room_types WHERE hotel_id=$1 ORDER BY created_at,id`, [hotelId]);
    return { roomTypes: result.rows };
  });

  app.patch('/v1/admin/room-types/:roomTypeId', async (request) => {
    const user = await actor(request, 'admin');
    const { roomTypeId } = parse(z.object({ roomTypeId: uuid }), request.params);
    const input = parse(z.object({ ...names, maxGuests: z.number().int().min(1).max(20), isActive: z.boolean() }).partial().refine(value => Object.keys(value).length > 0, 'Provide a field to update'), request.body);
    return transaction(async (client) => {
      const changed = await client.query(`UPDATE room_types SET is_active=COALESCE($2,is_active),name_ar=COALESCE($3,name_ar),
        name_en=COALESCE($4,name_en),name_tr=COALESCE($5,name_tr),max_guests=COALESCE($6,max_guests)
        WHERE id=$1 RETURNING id,is_active AS "isActive",name_ar AS "nameAr",name_en AS "nameEn",name_tr AS "nameTr",max_guests AS "maxGuests"`,
      [roomTypeId, input.isActive ?? null, input.nameAr ?? null, input.nameEn ?? null, input.nameTr ?? null, input.maxGuests ?? null]);
      if (!changed.rowCount) throw new ApiError(404, 'Room type not found');
      await audit(client, user.id, 'room_type.update', 'room_type', roomTypeId, input);
      return changed.rows[0];
    });
  });
}
