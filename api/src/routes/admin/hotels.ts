import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool, transaction } from '../../db.js';
import { ApiError } from '../../errors.js';
import { audit } from '../../inventory.js';
import { parse, uuid, names } from '../../http/validation.js';
import { actor } from '../../http/authentication.js';
import { hotelContentSchema } from '../../hotel-content.js';
import { uploadedImagePattern } from '../../hotel-image-urls.js';

export function registerAdminHotelsRoutes(app: FastifyInstance): void {
  app.get('/v1/admin/hotels', async (request) => {
    await actor(request, 'admin');
    const result = await pool.query('SELECT h.id,h.slug,h.name_ar AS "nameAr",h.name_en AS "nameEn",h.name_tr AS "nameTr",h.city,h.is_active AS "isActive",h.is_published AS "isPublished",h.content,c.name_ar AS "cityNameAr",c.name_en AS "cityNameEn",c.name_tr AS "cityNameTr" FROM hotels h JOIN cities c ON c.slug=h.city ORDER BY h.created_at');
    return { hotels: result.rows };
  });

  app.post('/v1/admin/hotels', async (request, reply) => {
    const user = await actor(request, 'admin');
    const input = parse(z.object({ slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80), ...names, city: z.string().min(1).max(80) }).strict(), request.body);
    const result = await transaction(async (client) => {
      if (!(await client.query('SELECT 1 FROM cities WHERE slug=$1',[input.city])).rowCount) throw new ApiError(400,'Choose a registered city');
      const created = await client.query<{ id: string }>(
        'INSERT INTO hotels (slug,name_ar,name_en,name_tr,city) VALUES ($1,$2,$3,$4,$5) RETURNING id',
        [input.slug, input.nameAr, input.nameEn, input.nameTr, input.city]);
      await audit(client, user.id, 'hotel.create', 'hotel', created.rows[0]!.id, { slug: input.slug });
      return created.rows[0]!;
    });
    return reply.code(201).send(result);
  });

  app.patch('/v1/admin/hotels/:hotelId', async (request) => {
    const user = await actor(request, 'admin');
    const { hotelId } = parse(z.object({ hotelId: uuid }), request.params);
    const input = parse(z.object({ ...names, slug: z.string().regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/).max(80), city: z.string().min(1).max(80), isActive: z.boolean(), isPublished: z.boolean() }).partial().strict().refine(value => Object.keys(value).length > 0, 'Provide a field to update'), request.body);
    // Preserve the existing activation contract; explicitly publishing alone
    // still never creates inventory or enables booking.
    if (input.isActive === true && input.isPublished === undefined) input.isPublished = true;
    return transaction(async (client) => {
      await client.query('SELECT id FROM users WHERE id=$1 FOR KEY SHARE', [user.id]);
      if (input.city && !(await client.query('SELECT 1 FROM cities WHERE slug=$1',[input.city])).rowCount) throw new ApiError(400,'Choose a registered city');
      const hotel = (await client.query<{ is_active: boolean; is_published: boolean }>('SELECT is_active,is_published FROM hotels WHERE id=$1 FOR UPDATE', [hotelId])).rows[0];
      if (!hotel) throw new ApiError(404, 'Hotel not found');
      if ((input.isActive ?? hotel.is_active) && !(input.isPublished ?? hotel.is_published)) throw new ApiError(400, 'Publish the hotel before enabling booking, or disable booking before unpublishing');
      const changed = await client.query(`UPDATE hotels SET is_active=COALESCE($2,is_active),name_ar=COALESCE($3,name_ar),
        name_en=COALESCE($4,name_en),name_tr=COALESCE($5,name_tr),slug=COALESCE($6,slug),city=COALESCE($7,city)
        ,is_published=COALESCE($8,is_published)
        WHERE id=$1 RETURNING id,is_active AS "isActive",is_published AS "isPublished",name_ar AS "nameAr",name_en AS "nameEn",name_tr AS "nameTr",slug,city`,
      [hotelId, input.isActive ?? null, input.nameAr ?? null, input.nameEn ?? null, input.nameTr ?? null, input.slug ?? null, input.city ?? null, input.isPublished ?? null]);
      if (!changed.rowCount) throw new ApiError(404, 'Hotel not found');
      await audit(client, user.id, 'hotel.update', 'hotel', hotelId, input);
      return changed.rows[0];
    });
  });

  app.put('/v1/admin/hotels/:hotelId/content', { bodyLimit: 128_000 }, async request => {
    const user = await actor(request, 'admin');
    const { hotelId } = parse(z.object({ hotelId: uuid }), request.params);
    const content = parse(hotelContentSchema, request.body);
    return transaction(async client => {
      await client.query('SELECT id FROM users WHERE id=$1 FOR KEY SHARE', [user.id]);
      await client.query('SELECT id FROM hotels WHERE id=$1 FOR UPDATE',[hotelId]);
      const uploadedIds = content.photos.map(photo=>uploadedImagePattern.exec(photo.src)?.[1]).filter(Boolean);
      if (uploadedIds.length) {
        const owned = await client.query('SELECT id FROM hotel_images WHERE hotel_id=$1 AND id=ANY($2::uuid[])',[hotelId,uploadedIds]);
        if (owned.rowCount !== uploadedIds.length) throw new ApiError(400,'Choose uploaded images belonging to this hotel');
      }
      const changed = await client.query('UPDATE hotels SET content=$2 WHERE id=$1 RETURNING id,content', [hotelId, JSON.stringify(content)]);
      if (!changed.rowCount) throw new ApiError(404, 'Hotel not found');
      await audit(client, user.id, 'hotel.content', 'hotel', hotelId, { photos: content.photos.length, amenities: content.amenities.length });
      return changed.rows[0];
    });
  });
}
