import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool,transaction } from '../../db.js';
import { ApiError } from '../../errors.js';
import { actor } from '../../http/authentication.js';
import { parse,uuid } from '../../http/validation.js';
import { discountInput,generatedDiscountCode } from '../../discounts.js';
import { audit } from '../../inventory.js';
export function registerDiscountRoutes(app:FastifyInstance) {
  app.get('/v1/admin/discounts',async request=>{
    await actor(request,'admin');
    const result=await pool.query(`SELECT d.id,d.code,d.kind,d.value,d.max_discount_halalas AS "maxDiscountHalalas",d.minimum_halalas AS "minimumHalalas",d.hotel_id AS "hotelId",d.starts_at AS "startsAt",d.ends_at AS "endsAt",d.max_uses AS "maxUses",d.is_active AS "isActive",
      count(h.id) FILTER(WHERE h.status='converted')::int AS used,count(h.id) FILTER(WHERE h.status='active' AND h.expires_at>now())::int AS reserved
      FROM discount_codes d LEFT JOIN booking_holds h ON h.discount_code_id=d.id GROUP BY d.id ORDER BY d.created_at DESC LIMIT 500`);
    return {discounts:result.rows};
  });
  app.post('/v1/admin/discounts',async(request,reply)=>{
    const user=await actor(request,'admin'),input=parse(discountInput,request.body),code=input.code||generatedDiscountCode();
    const result=await transaction(async client=>{
      await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,19))',[code]);
      if ((await client.query('SELECT 1 FROM discount_codes WHERE code=$1',[code])).rowCount) throw new ApiError(409,'Discount code already exists');
      if (input.hotelId&&!(await client.query('SELECT 1 FROM hotels WHERE id=$1',[input.hotelId])).rowCount) throw new ApiError(400,'Hotel not found');
      const created=(await client.query(`INSERT INTO discount_codes(code,kind,value,max_discount_halalas,minimum_halalas,hotel_id,starts_at,ends_at,max_uses,created_by) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9,$10) RETURNING id,code`,[code,input.kind,input.value,input.maxDiscountHalalas??null,input.minimumHalalas,input.hotelId??null,input.startsAt,input.endsAt,input.maxUses,user.id])).rows[0];
      await audit(client,user.id,'discount.create','discount',created.id,{code,kind:input.kind,value:input.value});return created;
    });return reply.code(201).send(result);
  });
  app.patch('/v1/admin/discounts/:discountId',async request=>{
    const user=await actor(request,'admin'),{discountId}=parse(z.object({discountId:uuid}),request.params),{isActive}=parse(z.object({isActive:z.boolean()}).strict(),request.body);
    return transaction(async client=>{const row=(await client.query('UPDATE discount_codes SET is_active=$2 WHERE id=$1 RETURNING id,code,is_active AS "isActive"',[discountId,isActive])).rows[0];if(!row)throw new ApiError(404,'Discount code not found');await audit(client,user.id,'discount.activation','discount',discountId,{isActive});return row;});
  });
}
