# Raha reservation API (local draft)

This is an independent TypeScript/Fastify/PostgreSQL backend for the future customer, Raha admin, and hotel-staff experiences. It is **not deployed** and the existing Vite marketing site still uses WhatsApp. No real payment provider or live hotel inventory is connected.

## Local setup

Requires Node 22+, pnpm 11, and PostgreSQL 17+. From this `api` directory:

1. Copy `.env.example` to `.env`. Replace `ADMIN_EMAIL`, `ADMIN_PASSWORD`, `DEV_MOCK_PAYMENT_KEY`, and `DEV_BOOKING_TOKEN_SECRET` with private values. Never commit `.env`.
2. Start PostgreSQL using `docker compose -f compose.yaml up -d` if Docker Desktop is running. The local-only database port is `127.0.0.1:55432`.
3. Run `pnpm install`, `pnpm migrate`, `pnpm seed`, then `pnpm bootstrap-admin`.
4. Save the printed TOTP secret in an authenticator app. Remove `ADMIN_PASSWORD` from `.env` after the initial account is made.
5. Run `pnpm dev`. The API listens on `127.0.0.1:4100`. `GET /health` tests its database connection.

Seeded hotels are **inactive drafts**. An admin must verify each hotel, create actual room types, configure per-day prices and allotments, and activate the records. No room count or rate is inferred from posters or marketing images.

## What works now

- Admin/staff password + TOTP login, eight-hour bearer sessions, hotel-scoped staff access and audit entries for operational changes.
- Admin creates/activates hotels and room types and sets nightly allotment and price in Saudi halalas.
- Staff views their assigned hotels and can block rooms only for those hotels. Blocks cannot consume already held or booked capacity.
- Staff can view only their hotel's arrival/departure lists and record check-in, check-out, or no-show. Guest email, rates, and payment details are not exposed in staff responses. Admin can review bookings and full inventory across hotels.
- Admin can inspect audit history, deactivate/reactivate staff accounts, and replace their hotel assignments. Deactivation immediately invalidates existing sessions.
- Public catalog, availability quotes, and 15-minute idempotent holds. Competing holds lock nightly inventory rows to prevent overselling. A quote is advisory; a hold performs the authoritative check.
- A **local-development-only** mock payment route can convert a live hold into a confirmed test booking. It requires a private `x-dev-mock-payment-key` header and both development secrets. It is absent when `NODE_ENV=production`; it does not charge a card.
- Guest booking lookup requires the booking access token. A guest can create a support thread; admin can read and reply. There is no self-service cancellation endpoint after confirmation.

Main routes are in `src/app.ts`. All money is stored as integer halalas. Check-out is exclusive. Holds do not create bookings until a payment-confirmation step succeeds.

### API map

| Audience | Routes | Notes |
| --- | --- | --- |
| Public | `GET /v1/hotels`, `GET /v1/availability`, `POST /v1/holds` | Holds require a unique `Idempotency-Key` header and expire after 15 minutes. |
| Guest | `GET /v1/bookings/:id`, `POST /v1/bookings/:id/support`, `GET /v1/bookings/:id/support/:threadId` | Use the separate booking access token as a Bearer token. No self-cancellation route exists. |
| Admin | `/v1/admin/hotels`, `/v1/admin/room-types`, `/v1/admin/bookings`, `/v1/admin/staff`, `/v1/admin/support`, `/v1/admin/audit` | Session Bearer token required. Full prices and booking details remain admin-only. |
| Hotel staff | `/v1/staff/hotels/:hotelId/room-types`, `/inventory`, `/stays`, `/bookings/:bookingId/:action` | Assigned hotels only; no payment or rate fields. Actions are `check-in`, `check-out`, and `no-show`. |
| Local testing | `POST /v1/dev/mock-payments` | Requires server-only development key; absent in production mode. |

Arrival-day rules use the `Asia/Riyadh` calendar. No-show can be marked only after the arrival day. Staff status updates are audited and idempotent when repeated. Deactivated staff sessions are revoked.

## Checks

Run `pnpm typecheck`, `pnpm test`, and `pnpm build`. With a disposable UTF-8 PostgreSQL database and `DATABASE_URL` set, run `pnpm migrate` and `pnpm test:integration`. Integration tests create records; **never aim them at a production database**.

## Before any public deployment

Do not expose this API yet. The next implementation stage must replace mock confirmation with Moyasar server-side payment creation and verified webhook handling; add shared, persistent login rate limiting, expiring/recoverable guest links and session/secret rotation; decide PCI/payment and merchant account ownership; establish actual hotel allotment contracts, operational responsibility, taxes, refund/escalation policy, and email/SMS booking delivery; add admin/staff/customer interfaces; and complete security and load testing. A deployed backend also needs a managed PostgreSQL database and a separate API deployment or Vercel serverless adaptation. The existing frontend's Vercel deployment settings are unchanged by this draft.

The customer policy in this draft is: once paid/confirmed, contact support; only admin handles the request. Staff cannot see or manage payments or support cases.
Operational check-out and no-show statuses do **not** automatically return a paid room to sellable inventory; admin policy for any exceptional release must be decided before launch.
