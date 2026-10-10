import type { FastifyInstance } from 'fastify';
import { z } from 'zod';
import { pool } from '../../db.js';
import { actor } from '../../http/authentication.js';
import { parse, uuid } from '../../http/validation.js';
import { pageFields, pageResult } from '../../pagination.js';
import { consumePublicRateLimit } from '../../rate-limit.js';
import { createPayout, changePayout } from '../../payouts.js';

const credentials = { adminPassword:z.string().min(1).max(200),adminTotp:z.string().regex(/^\d{6}$/).optional() };
const note = z.string().trim().min(5).max(2000);
export function registerPayoutRoutes(app: FastifyInstance) {
  app.get('/v1/admin/payouts',async request=>{
    await actor(request,'admin');
    const {hotelId,...page} = parse(z.object({...pageFields,hotelId:uuid.optional()}),request.query);
    const result = await pool.query(`SELECT p.id,p.hotel_id AS "hotelId",h.name_ar AS "hotelNameAr",h.name_en AS "hotelNameEn",p.amount_halalas AS "amountHalalas",p.note,p.status,p.execution_mode AS "executionMode",p.reference,p.reconciliation_note AS "reconciliationNote",p.created_at AS "createdAt",
      (SELECT count(*)::integer FROM hotel_payout_items i WHERE i.batch_id=p.id) AS "itemCount",
      NOT EXISTS(SELECT 1 FROM hotel_payout_items i JOIN hotel_settlement_entries s ON s.id=i.settlement_id JOIN bookings b ON b.id=s.booking_id LEFT JOIN payment_attempts payment ON payment.id=b.funding_payment_attempt_id WHERE i.batch_id=p.id AND (payment.id IS NULL OR payment.provider<>'mock')) AS "mockOnly"
      FROM hotel_payout_batches p JOIN hotels h ON h.id=p.hotel_id WHERE ($3::uuid IS NULL OR p.hotel_id=$3) ORDER BY p.created_at DESC,p.id DESC LIMIT $1 OFFSET $2`,[page.limit+1,page.offset,hotelId??null]);
    return pageResult('payouts',result.rows,page);
  });
  app.get('/v1/admin/payouts/:payoutId',async request=>{
    await actor(request,'admin'); const {payoutId}=parse(z.object({payoutId:uuid}),request.params);
    const result = await pool.query(`SELECT i.settlement_id AS "settlementId",i.amount_halalas AS "amountHalalas",i.released_at AS "releasedAt",s.booking_id AS "bookingId"
      FROM hotel_payout_items i JOIN hotel_settlement_entries s ON s.id=i.settlement_id WHERE i.batch_id=$1 ORDER BY i.settlement_id`,[payoutId]);
    return {items:result.rows};
  });
  app.post('/v1/admin/payouts',async(request,reply)=>{
    const user=await actor(request,'admin'),limit=await consumePublicRateLimit('credential_reauth',user.id,10,900);
    if(!limit.allowed) return reply.header('Retry-After',String(limit.retryAfterSeconds)).code(429).send({error:'Too many authentication attempts. Please try again later.'});
    const input=parse(z.object({...credentials,hotelId:uuid,settlementIds:z.array(uuid).min(1).max(100),note}).strict(),request.body);
    const result=await createPayout({...input,adminId:user.id,idempotencyKey:parse(uuid,request.headers['idempotency-key'])});
    return reply.code(result.reused?200:201).send(result);
  });
  app.post('/v1/admin/payouts/:payoutId/action',async(request,reply)=>{
    const user=await actor(request,'admin'),limit=await consumePublicRateLimit('credential_reauth',user.id,10,900);
    if(!limit.allowed) return reply.header('Retry-After',String(limit.retryAfterSeconds)).code(429).send({error:'Too many authentication attempts. Please try again later.'});
    const {payoutId}=parse(z.object({payoutId:uuid}),request.params);
    const input=parse(z.discriminatedUnion('action',[
      z.object({...credentials,action:z.literal('void')}).strict(),
      z.object({...credentials,action:z.literal('execute'),outcome:z.enum(['succeeded','failed','uncertain'])}).strict(),
      z.object({...credentials,action:z.literal('reconcile'),outcome:z.enum(['succeeded','failed']),reference:z.string().max(100),note}).strict(),
    ]),request.body);
    return changePayout({...input,adminId:user.id,payoutId});
  });
}
