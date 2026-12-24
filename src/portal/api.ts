export const apiBase = (
  import.meta.env.VITE_API_BASE_URL || (import.meta.env.DEV ? "/backend" : "")
).replace(/\/$/, "");
export class ApiFailure extends Error {
  constructor(
    message: string,
    public status: number,
    public retryAfter = 0,
  ) {
    super(message);
  }
}
export type ApiOptions = {
  method?: string;
  body?: unknown;
  upload?: Blob;
  token?: string;
  checkoutToken?: string;
  hotelCheckInToken?: string;
  bookingToken?: string;
  idempotencyKey?: string;
  signal?: AbortSignal;
};
export async function api<T>(
  path: string,
  options: ApiOptions = {},
): Promise<T> {
  const controller = new AbortController();
  const body = options.body === undefined && ["POST", "PUT", "PATCH", "DELETE"].includes(options.method || "GET") && !options.upload
    ? {}
    : options.body;
  const abort = () => controller.abort();
  options.signal?.addEventListener("abort", abort, { once: true });
  if (options.signal?.aborted) controller.abort();
  const timeout = window.setTimeout(abort, 20000);
  try {
    const response = await fetch(`${apiBase}${path}`, {
      method: options.method || "GET",
      signal: controller.signal,
      cache: "no-store",
      headers: {
        ...(options.upload ? { "Content-Type": "application/octet-stream" } : body !== undefined
          ? { "Content-Type": "application/json" }
          : {}),
        ...(options.token ? { Authorization: `Bearer ${options.token}` } : {}),
        ...(options.checkoutToken
          ? { "X-Checkout-Token": options.checkoutToken }
          : {}),
        ...(options.hotelCheckInToken ? { 'X-Hotel-Check-In-Token': options.hotelCheckInToken } : {}),
        ...(options.bookingToken
          ? { "X-Booking-Token": options.bookingToken }
          : {}),
        ...(options.idempotencyKey
          ? { "Idempotency-Key": options.idempotencyKey }
          : {}),
      },
      body:
        options.upload ?? (body !== undefined ? JSON.stringify(body) : undefined),
    });
    const data = (await response.json().catch(() => ({}))) as Record<
      string,
      unknown
    >;
    if (!response.ok) {
      if (response.status === 401 && options.token)
        window.dispatchEvent(
          new CustomEvent("raha-session-expired", { detail: options.token }),
        );
      throw new ApiFailure(
        typeof data.error === "string"
          ? data.error
          : `Request failed (${response.status})`,
        response.status,
        Number(response.headers.get("Retry-After")) || 0,
      );
    }
    return data as T;
  } catch (error) {
    if (error instanceof ApiFailure || options.signal?.aborted) throw error;
    throw new ApiFailure(
      "The server could not be reached. Check your connection. If you started a payment, check its status before paying again.",
      0,
    );
  } finally {
    clearTimeout(timeout);
    options.signal?.removeEventListener("abort", abort);
  }
}
export function hotelImageSrc(src: string): string {
  return /^\/v1\/hotel-images\/[a-f0-9-]+$/.test(src) ? `${apiBase}${src}` : src;
}
export type Hotel = {
  id: string;
  slug: string;
  nameAr: string;
  nameEn: string;
  nameTr: string;
  city: string;
  cityNameAr?: string;
  cityNameEn?: string;
  cityNameTr?: string;
  isActive?: boolean;
  isPublished?: boolean;
  content?: HotelPresentation | null;
  roomTypes?: RoomType[];
};
export type LocalizedText = [string, string, string];
export type City = { id: string; nameAr: string; nameEn: string; nameTr: string };
export type HotelPresentation = {
  description: LocalizedText;
  photos: { src: string; label: LocalizedText }[];
  amenities: LocalizedText[];
};
export type RoomType = {
  id: string;
  nameAr: string;
  nameEn: string;
  nameTr: string;
  maxGuests: number;
  photos?:HotelPresentation['photos'];
  isActive?: boolean;
};
export type Booking = {
  id: string;
  status: string;
  guestName?: string;
  guestEmail?: string;
  guestPhone?: string;
  checkIn: string;
  checkOut: string;
  rooms: number;
  guests: number;
  totalHalalas?: number;
  subtotalHalalas?:number;
  discountHalalas?:number;
  discountCode?:string|null;
  hotelName?: string;
  roomTypeName?: string;
  hotelId?: string;
};
export type Pagination = {
  hasMore: boolean;
  nextOffset: number | null;
  limit: number;
  offset: number;
};
export type PageResult<T> = Record<string, unknown> & {
  pagination: Pagination;
};
export type Role = "admin" | "hotel_staff";
export type Session = {
  token: string;
  user: { id: string; role: Role; email: string };
  expiresInSeconds?: number;
  expiresAt: number;
};
export const sar = (halalas: number, locale = "en-SA") =>
  new Intl.NumberFormat(locale, { style: "currency", currency: "SAR" }).format(
    halalas / 100,
  );
export const localDay = (offset = 0) => {
  const parts = new Intl.DateTimeFormat("en", {
    timeZone: "Asia/Riyadh",
    year: "numeric",
    month: "2-digit",
    day: "2-digit",
  }).formatToParts(new Date(Date.now() + offset * 86400000));
  const part = (key: string) => parts.find((p) => p.type === key)?.value;
  return `${part("year")}-${part("month")}-${part("day")}`;
};
export const query = (values: Record<string, string | number | undefined>) =>
  new URLSearchParams(
    Object.entries(values)
      .filter(([, v]) => v !== undefined && v !== "")
      .map(([k, v]) => [k, String(v)]),
  ).toString();
export const isUuid = (value: string) =>
  /^[0-9a-f]{8}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{4}-[0-9a-f]{12}$/i.test(value);
