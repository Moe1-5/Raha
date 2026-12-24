import { pool, transaction } from './db.js';
import type { PoolClient } from 'pg';
import { queueAdminBookingEmail } from './admin-booking-emails.js';
import { todayInSaudi } from './dates.js';
import { ApiError } from './errors.js';
import { audit } from './inventory.js';
import { nextStayStatus, type StayAction } from './stay-state.js';
import { defaultPage, pageResult, type Page } from './pagination.js';

export function checkedRange(from: string, to: string, maxDays = 90): void {
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
  if (!Number.isInteger(days) || days < 0 || days > maxDays) throw new ApiError(400, `Calendar range must be 0–${maxDays} days`);
}

export async function adminBookings(from: string, to: string, hotelId?: string, status?: string, page: Page = defaultPage) {
  checkedRange(from, to);
  const result = await pool.query(
    `SELECT b.id,b.status,b.guest_name AS "guestName",b.guest_email AS "guestEmail",b.guest_phone AS "guestPhone",
      b.check_in::text AS "checkIn",b.check_out::text AS "checkOut",b.room_count AS rooms,b.guest_count AS guests,
      b.total_halalas AS "totalHalalas",b.created_at AS "createdAt",
      h.id AS "hotelId",h.name_en AS "hotelName",r.id AS "roomTypeId",r.name_en AS "roomTypeName"
     FROM bookings b JOIN room_types r ON r.id=b.room_type_id JOIN hotels h ON h.id=r.hotel_id
     WHERE b.check_in <= $2 AND b.check_out >= $1 AND ($3::uuid IS NULL OR h.id=$3) AND ($4::text IS NULL OR b.status=$4)
     ORDER BY b.check_in,b.created_at,b.id LIMIT $5 OFFSET $6`, [from, to, hotelId ?? null, status ?? null, page.limit + 1, page.offset]);
  return pageResult('bookings', result.rows, page);
}

export async function staffStays(userId: string, hotelId: string, date: string, kind: 'arrivals' | 'departures', page: Page = defaultPage) {
  const assigned = await pool.query('SELECT 1 FROM user_hotel_assignments WHERE user_id=$1 AND hotel_id=$2', [userId, hotelId]);
  if (!assigned.rowCount) throw new ApiError(403, 'Hotel is not assigned to this account');
  const dateColumn = kind === 'arrivals' ? 'b.check_in' : 'b.check_out';
  const result = await pool.query(
    `SELECT b.id,b.status,b.guest_name AS "guestName",b.guest_phone AS "guestPhone",
       b.check_in::text AS "checkIn",b.check_out::text AS "checkOut",b.room_count AS rooms,b.guest_count AS guests,
       r.id AS "roomTypeId",r.name_en AS "roomTypeName"
     FROM bookings b JOIN room_types r ON r.id=b.room_type_id
     WHERE r.hotel_id=$1 AND ${dateColumn}=$2 ORDER BY b.guest_name,b.id LIMIT $3 OFFSET $4`, [hotelId, date, page.limit + 1, page.offset]);
  return { hotelId, date, kind, ...pageResult('bookings', result.rows, page) };
}

export async function adminBookingDetail(bookingId: string) {
  const booking = await pool.query(`SELECT b.id,b.status,b.guest_name AS "guestName",b.guest_email AS "guestEmail",
    b.guest_phone AS "guestPhone",b.check_in::text AS "checkIn",b.check_out::text AS "checkOut",
    b.room_count AS rooms,b.guest_count AS guests,b.total_halalas AS "totalHalalas",b.subtotal_halalas AS "subtotalHalalas",b.discount_halalas AS "discountHalalas",b.discount_code AS "discountCode",b.created_at AS "createdAt",
    b.customer_id AS "customerId",h.id AS "hotelId",h.name_en AS "hotelName",r.id AS "roomTypeId",r.name_en AS "roomTypeName"
    FROM bookings b JOIN room_types r ON r.id=b.room_type_id JOIN hotels h ON h.id=r.hotel_id WHERE b.id=$1`, [bookingId]);
  if (!booking.rows[0]) throw new ApiError(404, 'Booking not found');
  const nights = await pool.query('SELECT stay_date::text AS date,price_halalas AS "priceHalalas" FROM booking_nights WHERE booking_id=$1 ORDER BY stay_date', [bookingId]);
  const payments = await pool.query(`SELECT p.id,p.provider,p.provider_reference AS "providerReference",p.amount_halalas AS "amountHalalas",p.status
    FROM payment_attempts p JOIN bookings b ON b.hold_id=p.hold_id WHERE b.id=$1 ORDER BY p.created_at,p.id`, [bookingId]);
  const settlement = await pool.query(`SELECT id,status,gross_halalas AS "grossHalalas",hotel_share_halalas AS "hotelShareHalalas",admin_note AS note
    FROM hotel_settlement_entries WHERE booking_id=$1`, [bookingId]);
  return { booking: booking.rows[0], nights: nights.rows, payments: payments.rows, settlement: settlement.rows[0] ?? null };
}

export async function adminReport(from: string, to: string, hotelId?: string) {
  checkedRange(from, to);
  // Reporting dates are Saudi calendar days of booking creation, NOT stay dates
  // or bank settlement dates. All amounts remain integer halalas.
  const result = await pool.query(`SELECT h.id AS "hotelId",h.name_en AS "hotelName",COUNT(b.id)::int AS bookings,
    COALESCE(SUM(b.total_halalas),0)::text AS "confirmedGrossHalalas",
    COUNT(*) FILTER (WHERE s.hotel_share_halalas IS NULL)::int AS "unallocatedSettlements",
    COALESCE(SUM(s.hotel_share_halalas),0)::text AS "allocatedHotelShareHalalas",
    COALESCE(SUM(s.hotel_share_halalas) FILTER (WHERE s.status='settled' AND s.settlement_mode='external_record'),0)::text AS "manuallySettledHotelShareHalalas"
    FROM bookings b JOIN room_types r ON r.id=b.room_type_id JOIN hotels h ON h.id=r.hotel_id
    LEFT JOIN hotel_settlement_entries s ON s.booking_id=b.id
    WHERE (b.created_at AT TIME ZONE 'Asia/Riyadh')::date BETWEEN $1 AND $2 AND ($3::uuid IS NULL OR h.id=$3)
    GROUP BY h.id,h.name_en ORDER BY h.id`, [from, to, hotelId ?? null]);
  const hotels = result.rows.map(row => ({ ...row, confirmedGrossHalalas: Number(row.confirmedGrossHalalas),
    allocatedHotelShareHalalas: Number(row.allocatedHotelShareHalalas), manuallySettledHotelShareHalalas: Number(row.manuallySettledHotelShareHalalas) }));
  return { from, to, dateBasis: 'booking_created_at', timeZone: 'Asia/Riyadh', currency: 'SAR', hotels,
    totals: hotels.reduce((total, row) => ({ bookings: total.bookings + row.bookings,
      confirmedGrossHalalas: total.confirmedGrossHalalas + row.confirmedGrossHalalas,
      unallocatedSettlements: total.unallocatedSettlements + row.unallocatedSettlements,
      allocatedHotelShareHalalas: total.allocatedHotelShareHalalas + row.allocatedHotelShareHalalas,
      manuallySettledHotelShareHalalas: total.manuallySettledHotelShareHalalas + row.manuallySettledHotelShareHalalas
    }), { bookings: 0, confirmedGrossHalalas: 0, unallocatedSettlements: 0, allocatedHotelShareHalalas: 0, manuallySettledHotelShareHalalas: 0 }) };
}

export async function changeStayStatus(userId: string, hotelId: string, bookingId: string, action: StayAction) {
  return transaction(async (client) => {
    const assignment = await client.query('SELECT 1 FROM user_hotel_assignments WHERE user_id=$1 AND hotel_id=$2', [userId, hotelId]);
    if (!assignment.rowCount) throw new ApiError(403, 'Hotel is not assigned to this account');
    return recordStayAction(client, userId, hotelId, bookingId, action);
  });
}

// Callers must authenticate a hotel assignment or validate a scoped email link first.
export async function recordStayAction(client: PoolClient, userId: string | null, hotelId: string, bookingId: string, action: StayAction, recipientId?: string) {
    const result = await client.query<{ id: string; status: string; check_in: string; check_out: string }>(
      `SELECT b.id,b.status,b.check_in::text,b.check_out::text FROM bookings b
       JOIN room_types r ON r.id=b.room_type_id WHERE b.id=$1 AND r.hotel_id=$2 FOR UPDATE OF b`, [bookingId, hotelId]);
    const booking = result.rows[0];
    if (!booking) throw new ApiError(404, 'Booking not found for this hotel');
    const { status: target, reused } = nextStayStatus(booking.status, action, booking.check_in, booking.check_out, todayInSaudi());
    if (reused) return { id: bookingId, status: target, reused: true };
    await client.query('UPDATE bookings SET status=$2 WHERE id=$1', [bookingId, target]);
    await audit(client, userId, `booking.${action}`, 'booking', bookingId, { from: booking.status, to: target, hotelId, source: recipientId ? 'hotel_email' : 'staff_portal', ...(recipientId ? { recipientId } : {}) });
    if (action === 'check-in') await queueAdminBookingEmail(client, bookingId, 'admin_guest_checked_in');
    return { id: bookingId, status: target, reused: false };
}

export async function hotelCalendar(hotelId: string, from: string, to: string, includeRates: boolean) {
  checkedRange(from, to);
  const result = await pool.query<{
    roomTypeId: string; roomTypeName: string; date: string; allotment: number; blocked: number;
    priceHalalas: number; held: string; booked: string;
  }>(`SELECT r.id AS "roomTypeId",r.name_en AS "roomTypeName",i.stay_date::text AS date,
      i.allotment,i.staff_blocked AS blocked,i.price_halalas AS "priceHalalas",
      (SELECT COALESCE(SUM(hold.room_count),0)::text FROM booking_holds hold
        JOIN hold_nights hn ON hn.hold_id=hold.id WHERE hold.room_type_id=r.id AND hn.stay_date=i.stay_date
        AND hold.status='active' AND hold.expires_at>now()) AS held,
      (SELECT COALESCE(SUM(b.room_count),0)::text FROM bookings b
        JOIN booking_nights bn ON bn.booking_id=b.id WHERE b.room_type_id=r.id AND bn.stay_date=i.stay_date AND b.status<>'cancelled') AS booked
      FROM room_types r JOIN inventory_days i ON i.room_type_id=r.id
      WHERE r.hotel_id=$1 AND i.stay_date BETWEEN $2 AND $3 ORDER BY r.id,i.stay_date`, [hotelId, from, to]);
  return { days: result.rows.map(({ priceHalalas, held, booked, ...row }) => ({
    ...row, held: Number(held), booked: Number(booked),
    available: Math.max(0, row.allotment - row.blocked - Number(held) - Number(booked)),
    ...(includeRates ? { priceHalalas } : {})
  })) };
}
