import type { PoolClient } from 'pg';
import { pool, transaction, type Queryable } from './db.js';
import { stayDates } from './dates.js';
import { ApiError } from './errors.js';
import { evaluateDiscount } from './discounts.js';

type Night = { stay_date: string; allotment: number; staff_blocked: number; price_halalas: number };
type Occupancy = { held: string; booked: string };

async function roomStatus(db: Queryable, roomTypeId: string) {
  const result = await db.query<{ max_guests: number; is_active: boolean; hotel_active: boolean; hotel_id: string }>(
    `SELECT r.max_guests, r.is_active, h.is_active AS hotel_active, h.id AS hotel_id
       FROM room_types r JOIN hotels h ON h.id = r.hotel_id WHERE r.id = $1`, [roomTypeId]);
  if (!result.rows[0]) throw new ApiError(404, 'Room type not found');
  return result.rows[0];
}

async function counts(db: Queryable, roomTypeId: string, date: string): Promise<{ held: number; booked: number }> {
  const result = await db.query<Occupancy>(
    `SELECT
       (SELECT COALESCE(SUM(h.room_count), 0)::text FROM booking_holds h
          JOIN hold_nights n ON n.hold_id = h.id
          WHERE h.room_type_id = $1 AND n.stay_date = $2 AND h.status = 'active' AND h.expires_at > now()) AS held,
       (SELECT COALESCE(SUM(b.room_count), 0)::text FROM bookings b
          JOIN booking_nights n ON n.booking_id = b.id
          WHERE b.room_type_id = $1 AND n.stay_date = $2 AND b.status<>'cancelled') AS booked`,
    [roomTypeId, date]);
  return { held: Number(result.rows[0]!.held), booked: Number(result.rows[0]!.booked) };
}

async function night(db: Queryable, roomTypeId: string, date: string, lock = false): Promise<Night | undefined> {
  const result = await db.query<Night>(
    `SELECT stay_date::text, allotment, staff_blocked, price_halalas FROM inventory_days WHERE room_type_id=$1 AND stay_date=$2${lock ? ' FOR UPDATE' : ''}`,
    [roomTypeId, date]);
  return result.rows[0];
}

export async function availability(roomTypeId: string, checkIn: string, checkOut: string, rooms: number, discountCode?: string) {
  const dates = stayDates(checkIn, checkOut);
  const room = await roomStatus(pool, roomTypeId);
  if (!room.is_active || !room.hotel_active) throw new ApiError(404, 'Room type not available');
  if (rooms < 1 || rooms > 10) throw new ApiError(400, 'Rooms must be between 1 and 10');
  const rows = await Promise.all(dates.map(async (date) => {
    const inventory = await night(pool, roomTypeId, date);
    if (!inventory) return { date, available: 0, priceHalalas: null };
    const occupancy = await counts(pool, roomTypeId, date);
    return { date, available: Math.max(0, inventory.allotment - inventory.staff_blocked - occupancy.held - occupancy.booked), priceHalalas: inventory.price_halalas };
  }));
  const enoughRooms = rows.every((row) => row.available >= rooms);
  const total = rows.reduce((sum, row) => sum + (row.priceHalalas ?? 0) * rooms, 0);
  const available = enoughRooms && total >= 100 && total <= 2_147_483_647;
  const discount=available?await evaluateDiscount(pool,discountCode,room.hotel_id,total):null;
  return { roomTypeId, checkIn, checkOut, rooms, available, subtotalHalalas:discount?.subtotalHalalas??null,discountHalalas:discount?.discountHalalas??0,discountCode:discount?.discountCode??null,totalHalalas: discount?.totalHalalas??null, nights: rows };
}

export async function createHold(input: { roomTypeId: string; checkIn: string; checkOut: string; rooms: number; guests: number; idempotencyKey: string; discountCode?:string }) {
  const dates = stayDates(input.checkIn, input.checkOut);
  if (input.rooms < 1 || input.rooms > 10 || input.guests < 1 || input.guests > 50) throw new ApiError(400, 'Invalid room or guest count');
  return transaction(async (client) => {
    // Serializes retries of one request, then inventory row locks serialize competing holds.
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1, 0))', [input.idempotencyKey]);
    const previous = await client.query<{ id: string; room_type_id: string; check_in: string; check_out: string; room_count: number; guest_count: number; total_halalas: number; expires_at: Date; status: string }>(
      `SELECT id, room_type_id, check_in::text, check_out::text, room_count, guest_count, total_halalas, expires_at, status,discount_code
       FROM booking_holds WHERE idempotency_key=$1`, [input.idempotencyKey]);
    if (previous.rows[0]) {
      const hold = previous.rows[0];
      if (hold.room_type_id !== input.roomTypeId || hold.check_in !== input.checkIn || hold.check_out !== input.checkOut || hold.room_count !== input.rooms || hold.guest_count !== input.guests || (hold as typeof hold & {discount_code:string|null}).discount_code !== (input.discountCode?.trim().toUpperCase()||null)) throw new ApiError(409, 'Idempotency key already used for another request');
      return { id: hold.id, totalHalalas: hold.total_halalas, expiresAt: hold.expires_at, status: hold.status, reused: true };
    }
    const room = await roomStatus(client, input.roomTypeId);
    if (!room.is_active || !room.hotel_active) throw new ApiError(404, 'Room type not available');
    if (input.guests > input.rooms * room.max_guests) throw new ApiError(400, 'Too many guests for selected rooms');
    // Lock the code before inventory locks, then revalidate the quote once prices are locked.
    if(input.discountCode) await client.query('SELECT id FROM discount_codes WHERE code=$1 FOR UPDATE',[input.discountCode.trim().toUpperCase()]);
    const prices: number[] = [];
    for (const date of dates) {
      const inventory = await night(client, input.roomTypeId, date, true);
      if (!inventory) throw new ApiError(409, `No inventory set for ${date}`);
      const occupancy = await counts(client, input.roomTypeId, date);
      if (inventory.allotment - inventory.staff_blocked - occupancy.held - occupancy.booked < input.rooms) throw new ApiError(409, `Not enough rooms on ${date}`);
      prices.push(inventory.price_halalas);
    }
    const total = prices.reduce((sum, price) => sum + price * input.rooms, 0);
    if (!Number.isSafeInteger(total) || total > 2_147_483_647) throw new ApiError(400, 'Stay total exceeds supported range');
    if (total < 100) throw new ApiError(409, 'Online payment requires at least SAR 1.00');
    const discount=await evaluateDiscount(client,input.discountCode,room.hotel_id,total,true);
    const inserted = await client.query<{ id: string; expires_at: Date }>(
      `INSERT INTO booking_holds (room_type_id, check_in, check_out, room_count, guest_count, total_halalas, expires_at, idempotency_key,subtotal_halalas,discount_halalas,discount_code_id,discount_code)
       VALUES ($1,$2,$3,$4,$5,$6,now() + interval '15 minutes',$7,$8,$9,$10,$11) RETURNING id,expires_at`,
      [input.roomTypeId, input.checkIn, input.checkOut, input.rooms, input.guests, discount.totalHalalas, input.idempotencyKey,total,discount.discountHalalas,discount.discountId,discount.discountCode]);
    for (let i = 0; i < dates.length; i++) await client.query('INSERT INTO hold_nights (hold_id,stay_date,price_halalas) VALUES ($1,$2,$3)', [inserted.rows[0]!.id, dates[i], prices[i]]);
    return { id: inserted.rows[0]!.id, ...discount, expiresAt: inserted.rows[0]!.expires_at, status: 'active', reused: false };
  });
}

export async function setInventory(actorId: string, roomTypeId: string, date: string, allotment: number, priceHalalas: number) {
  validateDay(date);
  if (!Number.isInteger(allotment) || allotment < 0 || allotment > 10000 || !Number.isSafeInteger(priceHalalas) || priceHalalas < 0) throw new ApiError(400, 'Invalid allotment or price');
  return transaction(async (client) => {
    await roomStatus(client, roomTypeId);
    return setInventoryDay(client, actorId, roomTypeId, date, allotment, priceHalalas);
  });
}

async function setInventoryDay(client: PoolClient, actorId: string, roomTypeId: string, date: string, allotment: number, priceHalalas: number) {
  await client.query(`INSERT INTO inventory_days (room_type_id,stay_date,allotment,price_halalas)
    VALUES ($1,$2,0,0) ON CONFLICT DO NOTHING`, [roomTypeId, date]);
  const current = await night(client, roomTypeId, date, true);
  if (!current) throw new ApiError(500, 'Inventory creation failed');
  const occupancy = await counts(client, roomTypeId, date);
  if (allotment < current.staff_blocked + occupancy.held + occupancy.booked) throw new ApiError(409, 'Allotment cannot be lower than blocked, held, and booked rooms');
  await client.query('UPDATE inventory_days SET allotment=$3,price_halalas=$4,updated_at=now() WHERE room_type_id=$1 AND stay_date=$2', [roomTypeId, date, allotment, priceHalalas]);
  await audit(client, actorId, 'inventory.set', 'room_type', roomTypeId, { date, allotment, priceHalalas });
  return { roomTypeId, date, allotment, priceHalalas, blocked: current.staff_blocked };
}

export async function setInventoryRange(actorId: string, roomTypeId: string, from: string, to: string, allotment: number, priceHalalas: number) {
  validateDay(from); validateDay(to);
  const start = Date.parse(`${from}T00:00:00Z`);
  const count = (Date.parse(`${to}T00:00:00Z`) - start) / 86_400_000 + 1;
  if (!Number.isInteger(count) || count < 1 || count > 90) throw new ApiError(400, 'Inventory range must contain 1–90 days');
  if (!Number.isInteger(allotment) || allotment < 0 || allotment > 10000 || !Number.isSafeInteger(priceHalalas) || priceHalalas < 0 || priceHalalas > 1_000_000_000) throw new ApiError(400, 'Invalid allotment or price');
  return transaction(async client => {
    await roomStatus(client, roomTypeId);
    const days = [];
    for (let index = 0; index < count; index++) {
      const date = new Date(start + index * 86_400_000).toISOString().slice(0, 10);
      days.push(await setInventoryDay(client, actorId, roomTypeId, date, allotment, priceHalalas));
    }
    return { roomTypeId, from, to, days };
  });
}

export async function setStaffBlock(actorId: string, hotelId: string, roomTypeId: string, date: string, blocked: number) {
  validateDay(date);
  if (!Number.isInteger(blocked) || blocked < 0 || blocked > 10000) throw new ApiError(400, 'Invalid blocked room count');
  return transaction(async (client) => {
    const room = await roomStatus(client, roomTypeId);
    if (room.hotel_id !== hotelId) throw new ApiError(403, 'Room does not belong to assigned hotel');
    const current = await night(client, roomTypeId, date, true);
    if (!current) throw new ApiError(404, 'Inventory not set for this day');
    const occupancy = await counts(client, roomTypeId, date);
    if (blocked + occupancy.held + occupancy.booked > current.allotment) throw new ApiError(409, 'Block would conflict with held or booked rooms');
    await client.query('UPDATE inventory_days SET staff_blocked=$3,updated_at=now() WHERE room_type_id=$1 AND stay_date=$2', [roomTypeId, date, blocked]);
    await audit(client, actorId, 'inventory.block', 'room_type', roomTypeId, { date, blocked });
    return { roomTypeId, date, blocked };
  });
}

export async function audit(client: PoolClient, actorId: string | null, action: string, targetType: string, targetId: string, details: object) {
  await client.query('INSERT INTO audit_events (actor_user_id, action, target_type, target_id, details) VALUES ($1,$2,$3,$4,$5)', [actorId, action, targetType, targetId, JSON.stringify(details)]);
}

export async function lockPaymentInventory(client: PoolClient, holdId: string, roomTypeId: string, checkoutExpiry?: Date): Promise<boolean> {
  // Payment conversion must take the same ordered inventory locks as new
  // holds/blocks. Recheck expiry only AFTER any lock wait, using database time.
  await client.query(`SELECT i.stay_date FROM inventory_days i JOIN hold_nights n ON n.stay_date=i.stay_date
    WHERE n.hold_id=$1 AND i.room_type_id=$2 ORDER BY i.stay_date FOR UPDATE OF i`, [holdId, roomTypeId]);
  const result = await client.query<{ unexpired: boolean }>(`SELECT expires_at>clock_timestamp()
    AND ($2::timestamptz IS NULL OR $2>clock_timestamp()) AS unexpired FROM booking_holds WHERE id=$1`, [holdId, checkoutExpiry ?? null]);
  return result.rows[0]?.unexpired === true;
}

export async function lockQuoteInventory(client: PoolClient, roomTypeId: string, dates: string[], rooms: number, guests: number) {
  const room = await roomStatus(client, roomTypeId);
  if (!room.is_active || !room.hotel_active || guests > rooms * room.max_guests) throw new ApiError(409, 'Quoted room is no longer available');
  for (const date of dates) {
    const inventory = await night(client, roomTypeId, date, true);
    const occupancy = await counts(client, roomTypeId, date);
    if (!inventory || inventory.allotment - inventory.staff_blocked - occupancy.held - occupancy.booked < rooms) {
      throw new ApiError(409, `Not enough rooms on ${date}`);
    }
  }
}

function validateDay(date: string) {
  const timestamp = Date.parse(`${date}T00:00:00Z`);
  if (!Number.isFinite(timestamp)) throw new ApiError(400, 'Invalid stay date');
  try { stayDates(date, new Date(timestamp + 86_400_000).toISOString().slice(0, 10)); }
  catch { throw new ApiError(400, 'Stay date must be today or later'); }
}
