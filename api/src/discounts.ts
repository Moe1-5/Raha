import { randomBytes } from 'node:crypto';
import { z } from 'zod';
import { type Queryable } from './db.js';
import { ApiError } from './errors.js';

export const discountCode = z.string().trim().toUpperCase().regex(/^[A-Z0-9][A-Z0-9_-]{2,31}$/);
export const discountInput = z.object({
  code: discountCode.optional(), kind:z.enum(['percentage','fixed']), value:z.number().int().min(1).max(100000000),
  maxDiscountHalalas:z.number().int().min(1).max(100000000).nullable().optional(),
  minimumHalalas:z.number().int().min(0).max(100000000).default(0), hotelId:z.uuid().nullable().optional(),
  startsAt:z.iso.datetime({offset:true}), endsAt:z.iso.datetime({offset:true}), maxUses:z.number().int().min(1).max(1000000),
}).strict().refine(v=>v.kind!=='percentage'||v.value<=90,'Percentage must be between 1 and 90')
  .refine(v=>Date.parse(v.endsAt)>Date.parse(v.startsAt),'Discount end must be after its start');
export function generatedDiscountCode() {return `RAHA-${randomBytes(6).toString('hex').toUpperCase()}`;}
export function discountAmount(subtotal:number,kind:string,value:number,cap:number|null) {
  const amount=Math.min(kind==='percentage'?Math.floor(subtotal*value/100):value,cap??Number.MAX_SAFE_INTEGER);
  if (!Number.isSafeInteger(amount)||amount<=0||subtotal-amount<100) throw new ApiError(400,'Discount must leave at least SAR 1.00 payable');
  return amount;
}
export async function evaluateDiscount(db:Queryable,code:string|undefined,hotelId:string,subtotal:number,lock=false) {
  if (!code) return {subtotalHalalas:subtotal,discountHalalas:0,totalHalalas:subtotal,discountCode:null,discountId:null};
  const row=(await db.query(`SELECT *,starts_at<=clock_timestamp() AND ends_at>clock_timestamp() AS valid_now FROM discount_codes WHERE code=$1${lock?' FOR UPDATE':''}`,[code.trim().toUpperCase()])).rows[0];
  const invalid=()=>new ApiError(400,'Discount code is invalid, expired or unavailable for this booking');
  if (!row||!row.is_active||!row.valid_now||(row.hotel_id&&row.hotel_id!==hotelId)||subtotal<row.minimum_halalas) throw invalid();
  // Converted holds consume a use permanently, including later cancellations/refunds.
  // Active holds reserve uses until expiry. Final validation is under this code's lock.
  const usage=(await db.query(`SELECT count(*)::int AS total FROM booking_holds WHERE discount_code_id=$1 AND (status='converted' OR (status='active' AND expires_at>clock_timestamp()))`,[row.id])).rows[0]!.total;
  if (usage>=row.max_uses) throw invalid();
  const amount=discountAmount(subtotal,row.kind,row.value,row.max_discount_halalas);
  return {subtotalHalalas:subtotal,discountHalalas:amount,totalHalalas:subtotal-amount,discountCode:row.code as string,discountId:row.id as string};
}
