import { pool, transaction } from './db.js';
import { todayInSaudi } from './dates.js';
import { ApiError } from './errors.js';
import { audit } from './inventory.js';
import { nextStayStatus, type StayAction } from './stay-state.js';

export function checkedRange(from: string, to: string, maxDays = 90): void {
  const days = (Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`)) / 86_400_000;
  if (!Number.isInteger(days) || days < 0 || days > maxDays) throw new ApiError(400, `Calendar range must be 0–${maxDays} days`);
}

export async function adminBookings(from: string, to: string, hotelId?: string, status?: string) {
  checkedRange(from, to);
  const result = await pool.query(
    `SELECT b.id,b.status,b.guest_name AS "guestName",b.guest_email AS "guestEmail",b.guest_phone AS "guestPhone",
      b.check_in::text AS "checkIn",b.check_out::text AS "checkOut",b.room_count AS rooms,b.guest_count AS guests,
      b.total_halalas AS "totalHalalas",b.created_at AS "createdAt",
      h.id AS "hotelId",h.name_en AS "hotelName",r.id AS "roomTypeId",r.name_en AS "roomTypeName"
     FROM bookings b JOIN room_types r ON r.id=b.room_type_id JOIN hotels h ON h.id=r.hotel_id
     WHERE b.check_in <= $2 AND b.check_out >= $1 AND ($3::uuid IS NULL OR h.id=$3) AND ($4::text IS NULL OR b.status=$4)
     ORDER BY b.check_in,b.created_at,b.id LIMIT 200`, [from, to, hotelId ?? null, status ?? null]);
  return { bookings: result.rows };
}

export async function staffStays(userId: string, hotelId: string, date: string, kind: 'arrivals' | 'departures') {
  const assigned = await pool.query('SELECT 1 FROM user_hotel_assignments WHERE user_id=$1 AND hotel_id=$2', [userId, hotelId]);
  if (!assigned.rowCount) throw new ApiError(403, 'Hotel is not assigned to this account');
  const dateColumn = kind === 'arrivals' ? 'b.check_in' : 'b.check_out';
  const result = await pool.query(
    `SELECT b.id,b.status,b.guest_name AS "guestName",b.guest_phone AS "guestPhone",
       b.check_in::text AS "checkIn",b.check_out::text AS "checkOut",b.room_count AS rooms,b.guest_count AS guests,
       r.id AS "roomTypeId",r.name_en AS "roomTypeName"
     FROM bookings b JOIN room_types r ON r.id=b.room_type_id
     WHERE r.hotel_id=$1 AND ${dateColumn}=$2 ORDER BY b.guest_name,b.id`, [hotelId, date]);
  return { hotelId, date, kind, bookings: result.rows };
}

export async function changeStayStatus(userId: string, hotelId: string, bookingId: string, action: StayAction) {
  return transaction(async (client) => {
    const assignment = await client.query('SELECT 1 FROM user_hotel_assignments WHERE user_id=$1 AND hotel_id=$2', [userId, hotelId]);
    if (!assignment.rowCount) throw new ApiError(403, 'Hotel is not assigned to this account');
    const result = await client.query<{ id: string; status: string; check_in: string; check_out: string }>(
      `SELECT b.id,b.status,b.check_in::text,b.check_out::text FROM bookings b
       JOIN room_types r ON r.id=b.room_type_id WHERE b.id=$1 AND r.hotel_id=$2 FOR UPDATE OF b`, [bookingId, hotelId]);
    const booking = result.rows[0];
    if (!booking) throw new ApiError(404, 'Booking not found for this hotel');
    const { status: target, reused } = nextStayStatus(booking.status, action, booking.check_in, booking.check_out, todayInSaudi());
    if (reused) return { id: bookingId, status: target, reused: true };
    await client.query('UPDATE bookings SET status=$2 WHERE id=$1', [bookingId, target]);
    await audit(client, userId, `booking.${action}`, 'booking', bookingId, { from: booking.status, to: target, hotelId });
    return { id: bookingId, status: target, reused: false };
  });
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
        JOIN booking_nights bn ON bn.booking_id=b.id WHERE b.room_type_id=r.id AND bn.stay_date=i.stay_date) AS booked
      FROM room_types r JOIN inventory_days i ON i.room_type_id=r.id
      WHERE r.hotel_id=$1 AND i.stay_date BETWEEN $2 AND $3 ORDER BY r.id,i.stay_date`, [hotelId, from, to]);
  return { days: result.rows.map(({ priceHalalas, held, booked, ...row }) => ({
    ...row, held: Number(held), booked: Number(booked),
    available: Math.max(0, row.allotment - row.blocked - Number(held) - Number(booked)),
    ...(includeRates ? { priceHalalas } : {})
  })) };
}
