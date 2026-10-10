import type {FastifyInstance} from 'fastify';
import {z} from 'zod';
import {pool,transaction} from '../db.js';
import {ApiError} from '../errors.js';
import {actor} from '../http/authentication.js';
import {parse,names} from '../http/validation.js';
import {audit} from '../inventory.js';

export function registerCitiesRoutes(app:FastifyInstance){
  app.get('/v1/cities',async()=>({cities:(await pool.query(`SELECT slug AS id,name_ar AS "nameAr",name_en AS "nameEn",name_tr AS "nameTr"
    FROM cities ORDER BY CASE slug WHEN 'makkah' THEN 0 WHEN 'madinah' THEN 1 ELSE 2 END,created_at,slug`)).rows}));
  app.post('/v1/admin/cities',async(request,reply)=>{
    const user=await actor(request,'admin');
    const input=parse(z.object({slug:z.string().max(80).regex(/^[a-z0-9]+(?:-[a-z0-9]+)*$/),...names}).strict(),request.body);
    const result=await transaction(async client=>{
      const row=(await client.query(`INSERT INTO cities(slug,name_ar,name_en,name_tr) VALUES($1,$2,$3,$4)
        ON CONFLICT(slug) DO NOTHING RETURNING slug AS id,name_ar AS "nameAr",name_en AS "nameEn",name_tr AS "nameTr"`,[input.slug,input.nameAr,input.nameEn,input.nameTr])).rows[0];
      if(!row)throw new ApiError(409,'City already exists; choose it from the city list');
      await audit(client,user.id,'city.create','city',input.slug,{...input});
      return row;
    });
    return reply.code(201).send(result);
  });
}
