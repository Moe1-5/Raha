/** Browser-side safety checks. Server availability and payment verification remain authoritative. */
export type StaySearch = {
  hotelId: string;
  roomTypeId: string;
  checkIn: string;
  checkOut: string;
  rooms: number;
  guests: number;
  discountCode?:string;
};
export type PaymentResult = {
  status: string;
  bookingId?: string;
  accessToken?: string;
  accessRecoveryRequired?: boolean;
};
export function stayFingerprint(search: StaySearch): string {
  return JSON.stringify([
    search.hotelId,
    search.roomTypeId,
    search.checkIn,
    search.checkOut,
    search.rooms,
    search.guests,
    search.discountCode?.trim().toUpperCase()||'',
  ]);
}
export function validStay(
  search: StaySearch,
  maxGuests: number,
  today: string,
): boolean {
  const day = (value: string) =>
    /^\d{4}-\d{2}-\d{2}$/.test(value) &&
    Number.isFinite(Date.parse(`${value}T00:00:00Z`)) &&
    new Date(`${value}T00:00:00Z`).toISOString().slice(0, 10) === value;
  return (
    !!search.hotelId &&
    !!search.roomTypeId &&
    day(search.checkIn) &&
    day(search.checkOut) &&
    search.checkIn >= today &&
    search.checkOut > search.checkIn &&
    Number.isInteger(search.rooms) &&
    search.rooms >= 1 &&
    search.rooms <= 10 &&
    Number.isInteger(search.guests) &&
    search.guests >= 1 &&
    search.guests <= 50 &&
    search.guests <= search.rooms * maxGuests
  );
}
/** An older poll must never replace a verified confirmation with pending/expired. */
export function mergePaymentResult(
  current: PaymentResult | null,
  incoming: PaymentResult,
): PaymentResult {
  if (current?.status === "confirmed")
    return incoming.status === "confirmed" &&
      incoming.bookingId === current.bookingId
      ? { ...current, ...incoming }
      : current;
  if (
    current?.status === "manual_review" &&
    ["pending", "expired"].includes(incoming.status)
  )
    return current;
  return incoming;
}
export function checkoutExpired(expiresAt: string, now = Date.now()): boolean {
  return checkoutRemaining(expiresAt, now) === 0;
}
/** Malformed deadlines must close payment controls, never produce a NaN timer. */
export function checkoutRemaining(expiresAt: string, now = Date.now()): number {
  const deadline = Date.parse(expiresAt);
  return Number.isFinite(deadline) && Number.isFinite(now)
    ? Math.max(0, deadline - now)
    : 0;
}
