# Raha reservation system — local review

This repo contains a React/Tailwind customer booking page (`/book`), Raha admin portal (`/admin`), hotel-staff portal (`/staff`), and a Fastify/PostgreSQL API in `api/`. The marketing site and WhatsApp links remain. **The reservation system has not been pushed or deployed.** Production booking remains off until explicitly enabled.

## Confirmed business rules

- Raha receives the whole customer payment through its Moyasar merchant account. Hotel settlement is a **manual admin-reviewed ledger**; changing an entry does not transfer funds.
- Raha admin enters actual nightly room allotments and prices. Hotel staff can block unsold rooms for offline use and record check-in/check-out/no-show for assigned hotels. Staff cannot see rates, payments, or another hotel's guests.
- Customers **cannot cancel after payment on the site**. They can message Support, which is Raha admin. There are no automatic cancellations or refunds.
- Paid bookings remain allocated after no-show or check-out; there is no automatic re-sale.

## Run locally

Requires Node 22+, pnpm 11, and PostgreSQL 17+ (or Docker Desktop).

1. Copy `api/.env.example` to `api/.env`. Set a private `BOOKING_ACCESS_SECRET` (32+ characters). For a no-card local demo use `DEV_BROWSER_MOCK=true`, `NODE_ENV=development`, and `ALLOWED_ORIGINS=http://localhost:5173,http://127.0.0.1:5173`.
2. Start PostgreSQL. From `api/`, `docker compose -f compose.yaml up -d` uses `127.0.0.1:55432` when Docker Desktop is running. Use a **UTF-8** database so Arabic/Turkish names work.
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

Admin/staff use password plus authenticator TOTP with eight-hour hashed bearer sessions. Customer booking access is a private token kept in that browser's `sessionStorage`, expiring after 90 days. Customers need the same browser to revisit the booking and admin replies. **Email/SMS confirmations and recovery on a new device are not implemented.** In-app admin replies are not emailed. A payment exception marked “resolved” or settlement marked “settled” is only an audit record—neither refunds via Moyasar nor transfers money to a hotel.

Before public launch, complete merchant onboarding, signed hotel inventory/settlement agreements, actual rates and availability, payment-provider sandbox testing including 3-D Secure/webhooks, secure confirmation delivery and recovery, abuse protection for public holds/login, backups, monitoring, secret rotation, load/security review, and legal/tax/payment review. Keep production booking disabled until these are done.

## Tests

Run frontend `pnpm typecheck && pnpm build`; in `api/`, run `pnpm typecheck && pnpm test && pnpm build`. For integration tests, use a **disposable UTF-8 PostgreSQL database**, set `DATABASE_URL`, run `pnpm migrate`, then `pnpm test:integration`. The tests create records; never aim them at production.
