# Reservation frontend handoff

Backend scope is implemented and locally verified. This does not authorize publishing it or changing the frontend. Preserve the cream/gold/teal theme, Cairo typography and mobile-first layouts when frontend work is requested.

## Shared contract

- Local base URL: `http://127.0.0.1:4100`, configured through `VITE_API_BASE_URL`. No database/payment-secret/email credentials in `VITE_*` variables. Only the public Moyasar key may reach the browser.
- Errors: `{ error: string }`; handle `400` validation, `401` expired credentials, `403` role/origin restriction, `404` unavailable/private records, `409` conflicts, `429` with `Retry-After`, and `502`/`503` upstream/configuration unavailable. A network error does not mean a card was never charged.
- Money: integer halalas, SAR; divide by 100 for display, never send formatted prices as authoritative values.
- Dates: `YYYY-MM-DD`; stays include check-in/exclude check-out. Staff operations/reporting use Saudi business dates. Holds last 15 minutes; use the server deadline, not a freshly reset browser timer.
- Hold/checkout creation each needs a separate 16–128 character `Idempotency-Key`. Reuse for an identical retry; generate a new one if inputs change.
- Customer/admin/staff sessions last eight hours. Keep bearer tokens out of URLs, analytics and persistent shared-device storage. Private guest booking tokens last 90 days. Clear local credentials on expiry/logout and escape all user text.
- Lists accept `limit`/`offset`, preserve their collection property and return `pagination.hasMore`/`nextOffset`. Do not silently truncate a list at 200 records.

## Customer

1. `GET /v1/hotels` supplies active hotels/room types. `GET /v1/availability?roomTypeId=...&checkIn=...&checkOut=...&rooms=...` supplies the server quote.
2. Guest checkout is available without an account. Optional sign-in uses `POST /v1/customer-access/requests` `{ email }`, then `POST /v1/customer-access/verify` `{ challengeId, code }`. The request response is intentionally generic. Offer guest checkout when email sign-in is unavailable.
3. `POST /v1/holds` `{ roomTypeId, checkIn, checkOut, rooms, guests }`, then `POST /v1/checkout-sessions` `{ holdId, guestName, guestEmail, guestPhone }`. Signed-in checkout adds its customer bearer and uses the verified email. Retain returned `id`, `clientToken`, `amountHalalas`, `expiresAt`, `mode` and public key.
4. For `mode=moyasar`, use the browser-side payment form with returned key/amount/currency and metadata `{ checkout_id: checkout.id }`. Card data goes directly to Moyasar. Confirm with `POST /v1/checkout-sessions/:id/confirm` `{ paymentId }` and `X-Checkout-Token`. Only local `mode=mock` may offer a clearly labelled no-charge demo.
5. Poll `GET /v1/checkout-sessions/:id` with `X-Checkout-Token`. `manual_review` means admin review, **not** a confirmed stay or an invitation to pay again. `pending` does not prove no charge occurred; a provider callback/webhook may still arrive. For expiry/conflicts, get a fresh quote before a new checkout.
6. `GET /v1/bookings/:id` and support routes accept its guest credential or owning customer session. `GET /v1/customer/bookings` lists only the customer's own bookings. `POST /v1/customer/bookings/:id/claim` needs customer bearer plus `X-Booking-Token`; matching email alone never exposes guest bookings.
7. Guest recovery: `POST /v1/booking-access/requests` `{ bookingId, email }`, then `POST /v1/booking-access/verify` `{ recoveryId, code }`. Replace the booking token after success; old tokens are revoked. Handle `accessRecoveryRequired` in checkout responses.
8. **No cancellation button after payment.** `POST /v1/bookings/:id/support` `{ message }` creates an admin conversation; `GET .../support` lists threads, `GET .../support/:threadId` opens one, `POST .../support/:threadId/replies` `{ message }` replies. Escape plain-text messages.
9. `GET /v1/customer/me` checks the session; `POST /v1/customer/logout` `{ allSessions: false|true }` revokes one/all customer sessions.

## Raha admin

- Login: `POST /v1/auth/login` `{ email, password, totp }`, then `/v1/auth/me`. The API enforces permissions; hidden buttons alone are not security.
- Catalog under `/v1/admin/hotels`; hotel updates `PATCH .../:hotelId`, room updates `PATCH /v1/admin/room-types/:roomTypeId`. Include AR/EN/TR names, city, capacity and explicit activation. New records are drafts.
- Calendar: `/v1/admin/hotels/:hotelId/inventory?from=...&to=...`. Daily update: `PUT /v1/admin/room-types/:roomTypeId/inventory/:stayDate` `{ allotment, priceHalalas }`. Bulk drops `/:stayDate`, adds `{ from, to }`, inclusive/max90 days. A conflict rolls back the entire batch.
- Booking list: `/v1/admin/bookings?from=...&to=...&hotelId=...&status=...`; detail `/v1/admin/bookings/:bookingId`; report `/v1/admin/reports?from=...&to=...&hotelId=...`. Reports use booking-created Saudi dates, not bank settlement dates.
- Existing staff/assignment routes under `/v1/admin/staff`; customer metadata `/v1/admin/customers`, activation `PATCH .../:customerId` `{ isActive }`.
- Support, exceptions and manual settlements: `/v1/admin/support`, `/v1/admin/payment-exceptions`, `/v1/admin/settlements`. Resolving/marking settled **does not refund or transfer funds**; never label these actions “Refund” or “Pay hotel”.
- `/v1/admin/notifications`, `POST .../:notificationId/retry`, `/v1/admin/audit`: show paginated metadata, never private email bodies/codes. Credential-reset controls require reauthentication; see README. Share new authenticator setup once through a secure channel.

## Hotel staff

- `/v1/staff/hotels` lists assigned hotels only. Room types/rate-free calendar are under `/v1/staff/hotels/:hotelId`.
- `PUT .../room-types/:roomTypeId/blocks/:stayDate` `{ blocked }` sets the **total**, not a delta. On `409`, refresh availability.
- `GET .../stays?date=...&kind=arrivals|departures` lists scoped/paginated guests. Stay actions: `POST .../bookings/:bookingId/check-in`, `check-out`, `no-show`. Invalid/early transitions fail; repeated valid actions are safe.
- No rates, payments, other-hotel guests, admin Support inbox, refunds or cancellations.

## Review before launch

Test mobile/RTL/multilingual screens, repeated taps, slow/lost connections, expired holds/sessions/codes, cross-role URLs and paid-under-review messaging. Finish account/recovery forms and admin delivery/maintenance/reporting controls locally. Real payment/SMTP tests and the operations checklist remain mandatory before separate publishing approval.
