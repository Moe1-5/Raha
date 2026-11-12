# Raha reservation system — local review

Current release status: [Production readiness — October 18](PRODUCTION_READINESS.md).
The older implementation notes below predate the completed account/recovery/admin
frontend, discounts, media management and isolated client demo. Those screens now
exist; real hosting, provider acceptance and business/operations launch gates
remain outstanding. Production booking has not been enabled by this audit.

This repo contains a React/Tailwind customer booking page (`/book`), Raha admin portal (`/admin`), hotel-staff portal (`/staff`), and a Fastify/PostgreSQL API in `api/`. The marketing site and WhatsApp links remain. **The reservation system has not been pushed or deployed.** Production booking remains off until explicitly enabled.

## Confirmed business rules

- Raha receives the whole customer payment through its Moyasar merchant account. Hotel settlement is a **manual admin-reviewed ledger**; changing an entry does not transfer funds.
- Raha admin enters actual nightly room allotments and prices. Hotel staff can block unsold rooms for offline use and record check-in/check-out/no-show for assigned hotels. Staff cannot see rates, payments, or another hotel's guests.
- Customers **cannot cancel after payment on the site**. They can message Support, which is Raha admin. There are no automatic cancellations or refunds.
- Paid bookings remain allocated after no-show or check-out; there is no automatic re-sale.

## Run locally

Requires Node 22+, pnpm 11, and PostgreSQL 17+ (or Docker Desktop).

1. Copy `api/.env.example` to `api/.env`. Set a private `BOOKING_ACCESS_SECRET` (32+ characters). For a no-card local demo use `DEV_BROWSER_MOCK=true`, `NODE_ENV=development`, and `ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173`.
2. Start PostgreSQL. From `api/`, `docker compose -f compose.yaml up -d` uses `127.0.0.1:55434` when Docker Desktop is running, avoiding the other local project's port 55432. Use a **UTF-8** database so Arabic/Turkish names work. Existing local `.env` files must use the same port as `compose.yaml`.
3. In `api/`, run `pnpm install`, `pnpm migrate`, and `pnpm seed`. Seeded hotels are inactive drafts with no fictional rates or allotments.
4. Set `ADMIN_EMAIL` and `ADMIN_PASSWORD` (16+ characters) in `api/.env`, run `pnpm bootstrap-admin`, then remove `ADMIN_PASSWORD`. Save the printed TOTP secret securely in an authenticator app.
5. Run `pnpm dev` in `api/` (port 4100). At repo root, run `pnpm install && pnpm dev` (port 5173). Set `VITE_ENABLE_RESERVATIONS=true` in an ignored root `.env.local` to show the marketing navigation link, or visit `/book` directly.
6. In `/admin`, verify and activate hotels, create/activate real room types, enter nightly prices in SAR and room allotments, and assign staff. Only then can customers book them. Backend money is stored as integer halalas.

For a disposable walkthrough instead, create a UTF-8 database named `raha_review`, set `DATABASE_URL` to it, `DEV_BROWSER_MOCK=true`, and private `REVIEW_ADMIN_PASSWORD` / `REVIEW_STAFF_PASSWORD`, then run `pnpm migrate`, `pnpm seed`, `pnpm seed:review` in `api/`. This inserts one clearly labeled **LOCAL DEMO HOTEL — NOT REAL**, 45 nights of sample availability, and review-only admin/staff accounts. The command prints one-time TOTP secrets. Never use that seed or database for production.

`GET /health` checks API/database connectivity. A deployment requires managed PostgreSQL and a separately hosted API. `vercel.json` serves the frontend SPA routes only; it does **not** deploy the API.

## Checkout and payment

The guest checks availability, creates a 15-minute hold, enters details and starts checkout. `DEV_BROWSER_MOCK=true` gives a clearly labeled local demo button that never charges a card and is unavailable in production. With Moyasar sandbox keys, the Moyasar browser form collects card input; the API fetches the resulting payment using the server-only key, checks `paid`, exact SAR amount and matching checkout metadata, and atomically confirms the booking. Webhooks are authenticated and independently verified by fetching the payment. Repeat callbacks cannot create a second booking. Paid payments received after the hold expires or with mismatched details go to an admin exception queue without an automatic booking.

For sandbox tests set `MOYASAR_PUBLISHABLE_KEY`, `MOYASAR_SECRET_KEY`, `MOYASAR_WEBHOOK_SECRET`, and `MOYASAR_LIVE=false`. Configure Moyasar's webhook URL as `POST https://your-api-host/v1/webhooks/moyasar`. For live charging, `MOYASAR_LIVE=true` **and** `ENABLE_LIVE_BOOKING=true` are both required. Never put the secret key in Git or a `VITE_*` variable. Set `VITE_API_BASE_URL` to the public HTTPS API host and include the frontend origin in `ALLOWED_ORIGINS`.

## Launch gates and current limits

The agreed backend scope is now implemented for local frontend integration. Optional customer accounts use single-use email codes and eight-hour hashed sessions; guest checkout remains available. A customer can attach an old guest booking only with its valid private booking token and matching verified email. Admin can manage account activation, edit multilingual hotel/room data, update up to 90 inventory dates atomically, inspect booking details and view Saudi-date operational financial summaries. Lists are paginated. See [the API contract](api/README.md), [frontend handoff](api/FRONTEND_HANDOFF.md) and [operations checklist](api/OPERATIONS.md). These additions are backend-only; the account and extended admin screens still need frontend integration.

Admin/staff use password plus authenticator TOTP with eight-hour hashed bearer sessions. Customer booking access is a private token kept in that browser's `sessionStorage`, expiring after 90 days. The API now supports email confirmation, support-update notices and booking recovery on another device through an eight-digit, single-use code. Configure SMTP and the encrypted email outbox as described in `api/README.md`; enable the delivery worker or schedule its delivery command. Successful recovery revokes previous booking access tokens. **Frontend recovery inputs, account-maintenance controls and the admin delivery-status screen still need integration. SMS is not implemented.** Admin/staff can change passwords with reauthentication; admins can reset staff passwords/authenticators, and a private operator command recovers a locked-out admin. All credential changes revoke sessions and are audited; see `api/README.md`. Login, room-hold, checkout-session, support-message and booking-recovery requests have database-backed per-IP limits; set `TRUSTED_PROXY_ADDRESSES` to the hosting platform's exact proxy addresses before launch, if applicable, so `request.ip` identifies visitors safely. Expired rate-limit records are pruned in bounded batches. A payment exception marked “resolved” or settlement marked “settled” is only an audit record—neither refunds via Moyasar nor transfers money to a hotel.

Before public launch, complete merchant onboarding, signed hotel inventory/settlement agreements, actual rates and availability, payment-provider sandbox testing including 3-D Secure/webhooks, secure confirmation delivery and recovery, bot/WAF protection beyond the API rate limits, backups, monitoring, secret rotation, load/security review, and legal/tax/payment review. Keep production booking disabled until these are done.

## Tests

Run frontend `pnpm typecheck && pnpm build`; in `api/`, run `pnpm typecheck && pnpm test && pnpm build`. For integration tests, use a **disposable UTF-8 PostgreSQL database**, set `DATABASE_URL`, run `pnpm migrate`, then `pnpm test:integration`. The tests create records; never aim them at production.

Local backend verification on 2026-10-03: TypeScript check/build, 12 unit tests and nine PostgreSQL integration tests passed. Coverage includes concurrent holds, payment/support boundaries, encrypted email/recovery, credential resets and concurrent migrations, plus optional customer account isolation/revocation, secure guest-booking claims, admin bulk-date rollback/reporting, payment-expiry lock waits and simulated Moyasar adapter/webhooks. SMTP was tested against a loopback inbox, not a real sender provider. Real card/3-D Secure and merchant sandbox testing still require client credentials. These checks are not a production security audit or load test.

The API image now builds successfully. Built migrations and the container's production-mode HTTP smoke check passed: healthy database connection, non-root runtime, no dev tooling/mock route, authenticated private APIs, safe browser-origin handling and live checkout disabled. A custom-format PostgreSQL backup restored to a separate disposable database with matching migration/booking/customer/audit counts and Arabic text. Next is frontend account/recovery/maintenance/reporting/delivery integration, followed by real SMTP/Moyasar tests and production operations/launch review. No backend changes have been pushed or deployed.
