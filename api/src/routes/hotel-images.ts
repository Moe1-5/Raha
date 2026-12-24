import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { actor } from '../http/authentication.js';
import { parse, uuid } from '../http/validation.js';
import { pool } from '../db.js';
import { ApiError } from '../errors.js';
import { consumePublicRateLimit } from '../rate-limit.js';
import { imageByteLimit, readHotelImage, storeHotelImage } from '../hotel-images.js';
import { imageUrl } from '../hotel-image-urls.js';
import type { StoredImageLocation } from '../image-storage.js';

export function registerHotelImageRoutes(app: FastifyInstance) {
  app.addContentTypeParser('application/octet-stream',{parseAs:'buffer'},(_request,body,done)=>done(null,body));
  app.post('/v1/admin/hotels/:hotelId/images',{
    bodyLimit:imageByteLimit,
    onRequest:async(request,reply)=>{
      const user = await actor(request,'admin');
      const limit = await consumePublicRateLimit('hotel_image_upload',user.id,40,60);
      if (!limit.allowed) return reply.header('Retry-After',String(limit.retryAfterSeconds)).code(429).send({error:'Too many image uploads. Please try again shortly.'});
    }
  },async(request,reply)=>{
    const user = await actor(request,'admin');
    const {hotelId} = parse(z.object({hotelId:uuid}),request.params);
    if (!Buffer.isBuffer(request.body)) throw new ApiError(400,'Upload an image file');
    return reply.code(201).send(await storeHotelImage(hotelId,user.id,request.body));
  });
  app.get('/v1/admin/hotels/:hotelId/images',async request=>{
    await actor(request,'admin');
    const {hotelId} = parse(z.object({hotelId:uuid}),request.params);
    const result = await pool.query('SELECT id,width,height,byte_size AS "byteSize",created_at AS "createdAt" FROM hotel_images WHERE hotel_id=$1 ORDER BY created_at DESC',[hotelId]);
    return {images:result.rows.map(row=>({...row,src:imageUrl(row.id)}))};
  });
  app.get('/v1/hotel-images/:imageId',async(request,reply)=>{
    const {imageId} = parse(z.object({imageId:uuid}),request.params);
    const admin = request.headers.authorization ? await actor(request,'admin') : null;
    const row = (await pool.query<StoredImageLocation>(`SELECT i.id,i.storage_provider AS "storageProvider",i.object_key AS "objectKey" FROM hotel_images i LEFT JOIN hotels h ON h.id=i.hotel_id
      WHERE i.id=$1 AND ($2::boolean OR (i.hotel_id IS NULL AND EXISTS(SELECT 1 FROM site_media m,jsonb_array_elements(m.photos) p WHERE p->>'src'=$3)) OR (h.is_published AND (EXISTS (
        SELECT 1 FROM jsonb_array_elements(COALESCE(h.content->'photos','[]'::jsonb)) p WHERE p->>'src'=$3) OR EXISTS(SELECT 1 FROM room_types r,jsonb_array_elements(r.photos) p WHERE r.hotel_id=h.id AND r.is_active AND p->>'src'=$3))))`,[imageId,!!admin,imageUrl(imageId)])).rows[0];
    if (!row) throw new ApiError(404,'Image not found');
    let bytes:Buffer;
    try { bytes = await readHotelImage(row); } catch(error) {
      if ((error as NodeJS.ErrnoException).code === 'ENOENT') throw new ApiError(404,'Image not found');
      throw error;
    }
    // No browser/CDN caching: unpublishing must also withdraw the image endpoint.
    return reply.type('image/webp').header('Cache-Control','no-store').send(bytes);
  });
}
