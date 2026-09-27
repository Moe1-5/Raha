export const apiBase = (import.meta.env.VITE_API_BASE_URL || 'http://127.0.0.1:4100').replace(/\/$/, '');

export class ApiFailure extends Error {
  constructor(message: string, public status: number) { super(message); }
}

export async function api<T>(path: string, options: { method?: string; body?: unknown; token?: string; checkoutToken?: string; idempotencyKey?: string } = {}): Promise<T> {
  let response: Response;
  try {
    response = await fetch(`${apiBase}${path}`, {
      method: options.method || 'GET',
      headers: {
        ...(options.body ? { 'Content-Type': 'application/json' } : {}),
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        ...(options.checkoutToken ? { 'X-Checkout-Token': options.checkoutToken } : {}),
        ...(options.idempotencyKey ? { 'Idempotency-Key': options.idempotencyKey } : {})
      },
      body: options.body ? JSON.stringify(options.body) : undefined
    });
  } catch {
    throw new ApiFailure('The reservation server is unavailable. Please try again later.', 0);
  }
  const data = await response.json().catch(() => ({})) as Record<string, unknown>;
  if (!response.ok) throw new ApiFailure(typeof data.error === 'string' ? data.error : `Request failed (${response.status})`, response.status);
  return data as T;
}

export type Hotel = { id: string; slug: string; nameAr: string; nameEn: string; nameTr: string; city: string; isActive?: boolean; roomTypes?: RoomType[] };
export type RoomType = { id: string; nameAr: string; nameEn: string; nameTr: string; maxGuests: number; isActive?: boolean };
export type Booking = { id: string; status: string; guestName: string; guestEmail?: string; guestPhone: string; checkIn: string; checkOut: string; rooms: number; guests: number; totalHalalas?: number; hotelName?: string; roomTypeName?: string; hotelId?: string };
export const sar = (halalas: number) => new Intl.NumberFormat('en-SA', { style: 'currency', currency: 'SAR' }).format(halalas / 100);
export const localDay = (offset = 0) => {
  const date = new Date(Date.now() + offset * 86_400_000);
  return new Intl.DateTimeFormat('en-CA', { timeZone: 'Asia/Riyadh', year: 'numeric', month: '2-digit', day: '2-digit' }).format(date);
};
