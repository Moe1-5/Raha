import { derivedToken } from './checkout.js';
import { todayInSaudi, stayDates } from './dates.js';
import { pool, transaction } from './db.js';
import { evaluateDiscount } from './discounts.js';
import { ApiError } from './errors.js';
import { audit, lockQuoteInventory } from './inventory.js';
import { queueBookingNotice } from './notifications.js';
import { pageResult, type Page } from './pagination.js';
import { tokenHash } from './security.js';

export async function listWhatsAppReservations(page: Page, hotelId?: string, reference?: string) {
  const { rows } = await pool.query(
    `SELECT c.id,c.guest_name AS "guestName",c.guest_email AS "guestEmail",c.guest_phone AS "guestPhone",
       h.check_in::text AS "checkIn",h.check_out::text AS "checkOut",h.total_halalas AS "totalHalalas",
       h.room_count AS rooms,h.guest_count AS guests,r.name_en AS "roomTypeName",hotel.name_en AS "hotelName"
     FROM checkout_sessions c JOIN booking_holds h ON h.id=c.hold_id
     JOIN room_types r ON r.id=h.room_type_id JOIN hotels hotel ON hotel.id=r.hotel_id
     WHERE c.channel='whatsapp' AND c.status='pending' AND c.expires_at>now()
       AND ($1::uuid IS NULL OR hotel.id=$1) AND ($2::uuid IS NULL OR c.id=$2)
     ORDER BY c.created_at DESC,c.id LIMIT $3 OFFSET $4`,
    [hotelId ?? null, reference ?? null, page.limit + 1, page.offset],
  );
  return pageResult('reservations', rows, page);
}

export async function confirmWhatsAppReservation(reference: string, adminId: string) {
  return transaction(async client => {
    const draft = (await client.query(
      `SELECT c.*,h.room_type_id,h.check_in::text,h.check_out::text,h.room_count,h.guest_count,
         h.total_halalas,h.subtotal_halalas,h.discount_code,r.hotel_id
       FROM checkout_sessions c JOIN booking_holds h ON h.id=c.hold_id
       JOIN room_types r ON r.id=h.room_type_id
       WHERE c.id=$1 AND c.channel='whatsapp' FOR UPDATE OF c,h`,
      [reference],
    )).rows[0];
    if (!draft) throw new ApiError(404, 'Reservation request not found');
    if (draft.status === 'confirmed') return { bookingId: draft.booking_id, reused: true };
    if (draft.status !== 'pending' || draft.check_in < todayInSaudi()) throw new ApiError(409, 'Reservation request expired');

    const discount = await evaluateDiscount(client, draft.discount_code ?? undefined, draft.hotel_id,
      draft.subtotal_halalas ?? draft.total_halalas, true);
    if (discount.totalHalalas !== draft.total_halalas) throw new ApiError(409, 'Quoted discount changed. Ask the guest for a new quote');
    await lockQuoteInventory(client, draft.room_type_id, stayDates(draft.check_in, draft.check_out), draft.room_count, draft.guest_count);
    const converted = await client.query(
      `UPDATE booking_holds SET status='converted' WHERE id=$1 AND status='expired'
         AND $2::timestamptz>clock_timestamp()`,
      [draft.hold_id, draft.expires_at],
    );
    if (!converted.rowCount) throw new ApiError(409, 'Reservation request expired or already used');
    await client.query(
      `INSERT INTO bookings (id,hold_id,room_type_id,guest_name,guest_email,guest_phone,check_in,check_out,
        room_count,guest_count,total_halalas,status,access_token_hash,customer_id)
       VALUES ($1,$2,$3,$4,$5,$6,$7,$8,$9,$10,$11,'confirmed',$12,$13)`,
      [reference, draft.hold_id, draft.room_type_id, draft.guest_name, draft.guest_email, draft.guest_phone,
        draft.check_in, draft.check_out, draft.room_count, draft.guest_count, draft.total_halalas,
        tokenHash(derivedToken('booking', reference)), draft.customer_id],
    );
    await client.query(
      'INSERT INTO booking_nights (booking_id,stay_date,price_halalas) SELECT $1,stay_date,price_halalas FROM hold_nights WHERE hold_id=$2',
      [reference, draft.hold_id],
    );
    await client.query("UPDATE checkout_sessions SET status='confirmed',booking_id=$1 WHERE id=$1", [reference]);
    await audit(client, adminId, 'booking.whatsapp_confirmed', 'booking', reference, {});
    await queueBookingNotice(client, reference, 'booking_confirmation', reference, 'whatsapp');
    return { bookingId: reference, reused: false };
  });
}
