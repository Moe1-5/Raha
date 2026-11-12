import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool,transaction } from '../../db.js';
import { actor } from '../../http/authentication.js';
import { parse } from '../../http/validation.js';
import { ApiError } from '../../errors.js';
import { photosSchema } from '../../hotel-content.js';
import { uploadedImagePattern,imageUrl } from '../../hotel-image-urls.js';
import { storeHotelImage,imageByteLimit } from '../../hotel-images.js';
import { consumePublicRateLimit } from '../../rate-limit.js';
import { audit } from '../../inventory.js';
export const mediaSlots=['hero','hero-background','offers','travel-flight','travel-bus','verta-card','rafahya-card','brand-raha','brand-rfm','verta-room','verta-buffet','rafahya-room','rafahya-buffet','rafahya-lobby','miraj','diwan','arjwan','abraj','welcome','transport'] as const;
export function registerSiteMediaRoutes(app:FastifyInstance) {
  app.get('/v1/site-media',async()=>({media:(await pool.query('SELECT slot,language,photos,updated_at AS "updatedAt" FROM site_media ORDER BY slot,language')).rows}));
  app.get('/v1/admin/site-images',async request=>{await actor(request,'admin');return {images:(await pool.query('SELECT id,width,height,byte_size AS "byteSize" FROM hotel_images WHERE hotel_id IS NULL ORDER BY created_at DESC')).rows.map(r=>({...r,src:imageUrl(r.id)}))};});
  app.post('/v1/admin/site-images',{bodyLimit:imageByteLimit,onRequest:async(request,reply)=>{const user=await actor(request,'admin');const limit=await consumePublicRateLimit('hotel_image_upload',user.id,40,60);if(!limit.allowed)return reply.header('Retry-After',String(limit.retryAfterSeconds)).code(429).send({error:'Too many image uploads. Please try again shortly.'});}},async(request,reply)=>{const user=await actor(request,'admin');if(!Buffer.isBuffer(request.body))throw new ApiError(400,'Upload an image file');return reply.code(201).send(await storeHotelImage(null,user.id,request.body));});
  app.put('/v1/admin/site-media/:slot/:language',{bodyLimit:128000},async request=>{
    const user=await actor(request,'admin'),{slot,language}=parse(z.object({slot:z.enum(mediaSlots),language:z.enum(['ar','en','tr'])}),request.params),{photos}=parse(z.object({photos:photosSchema}).strict(),request.body);
    if(!['hero','offers','travel-flight','travel-bus'].includes(slot)&&photos.length>1)throw new ApiError(400,'This image position accepts one image');
    return transaction(async client=>{
      const ids=photos.map(p=>uploadedImagePattern.exec(p.src)?.[1]).filter(Boolean);
      if(ids.length&&(await client.query('SELECT id FROM hotel_images WHERE hotel_id IS NULL AND id=ANY($1::uuid[])',[ids])).rowCount!==ids.length)throw new ApiError(400,'Choose uploaded images from the site library');
      await client.query('INSERT INTO site_media(slot,language,photos,updated_by) VALUES($1,$2,$3,$4) ON CONFLICT(slot,language) DO UPDATE SET photos=$3,updated_by=$4,updated_at=now()',[slot,language,JSON.stringify(photos),user.id]);
      await audit(client,user.id,'site.media_update','site_media',`${slot}:${language}`,{photos:photos.length});return {slot,language,photos};
    });
  });
}
