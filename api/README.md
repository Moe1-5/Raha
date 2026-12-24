# Raha reservation API

For private Cloudflare image storage, see [R2 setup, verification and migration](R2_STORAGE.md). `IMAGE_STORAGE_PROVIDER=r2` applies to hotel/room and site/offer uploads. It preserves existing image URLs and publication controls. Filesystem storage remains available for local development and persistent-volume deployments.

Current release evidence and outstanding hosting/provider/business requirements:
[Production readiness — October 18](../PRODUCTION_READINESS.md). Use
`bun run production:check` in the intended production environment, or
`node dist/cli/production-readiness.js` in the built image. Add `--launch` only
when assessing approved live checkout. Checks are read-only and do not expose
secret values; passing them does not prove real payments, email or backups.

See [the reservation system guide](../RESERVATION_SYSTEM.md) for setup, roles, local demo, checkout, and launch gates. The API is not deployed yet and is not included in the Vercel frontend deployment; it must be hosted separately.

The agreed reservation backend is implemented for local frontend integration. See [the frontend API handoff](FRONTEND_HANDOFF.md). Real-provider verification and hosting operations are separate launch gates, not completed by the local test suite.

The API is TypeScript/Fastify with PostgreSQL migrations in `migrations/`. `src/app.ts` only builds the server. Feature routes live in `src/routes/`, with shared authentication, validation and HTTP security in `src/http/`. See [ARCHITECTURE.md](./ARCHITECTURE.md) for the module map and extension guide. The API includes:

- Public: hotel catalog, live availability, 15-minute idempotent holds, checkout sessions, and verified Moyasar callback/webhook handling.
- Customer: guest checkout or optional email/password account with verified-email registration, own booking list, secure guest-booking claim, private booking lookup and in-app support conversation. No self-service cancellation.
- Email: encrypted persistent outbox for confirmations, support-update notices and single-use guest recovery codes. SMTP delivery retries up to six times; admin can inspect delivery status and retry eligible failed messages.
- Raha admin: editable multilingual hotel/room catalog, nightly inventory/rates (including atomic date ranges), staff and assignments, customer account activation, booking details, Saudi-date financial summaries, support, audit, payment exceptions, and a manual hotel-settlement ledger.
- Hotel staff: assigned hotels only, inventory blocks, arrivals/departures, check-in/check-out/no-show. No payment or admin access.
- Abuse controls: database-backed per-IP windows allow 30 holds per 15 minutes, 12 checkout starts per hour, 12 support messages per hour, and 20 admin login attempts per 15 minutes; admin login also has a per-email limit. A 429 response includes `Retry-After`. Before deployment behind a proxy, set `TRUSTED_PROXY_ADDRESSES` to the hosting platform's exact proxy IPs/CIDRs so Fastify resolves `request.ip` safely; never enable trust for arbitrary proxies.

Run `bun run typecheck`, `bun run test`, and `bun run build`. For integration tests use a **disposable UTF-8 PostgreSQL database**, run `bun run migrate`, then `bun run test:integration`. Never run integration tests against production data. The server defaults to loopback in local development and binds to `0.0.0.0` in production so a container or managed host can reach it; set `HOST` explicitly only when the platform requires a different bind address.

Server startup rejects invalid ports, browser allowlist entries containing paths/credentials, and non-HTTPS production origins. Production requires the private booking secret even while checkout is disabled. Development mock checkout is forbidden there, and enabling live booking requires all Moyasar live settings. API responses disable caching; invalid JSON, oversized bodies and unsupported content types return generic 400/413/415 errors without logging rejected credential fragments.

## Container deployment

Build the standalone API image from the repository root with `docker build -t raha-api:local ./api`. Provide `DATABASE_URL`, a private 32+ character `BOOKING_ACCESS_SECRET`, the approved `ALLOWED_ORIGINS`, and the Moyasar environment variables through the hosting provider's secret manager; do not copy `.env` into the image. Run migrations as a one-off release step using the same image and database settings with command `node dist/cli/migrate.js`, then start the service with `docker run` or the host's container runner. An advisory lock serializes concurrent migration jobs, and each migration commits atomically. The image runs as the unprivileged `node` user, binds to `0.0.0.0:4100`, and its health check includes database connectivity. Keep `MOYASAR_LIVE` and `ENABLE_LIVE_BOOKING` false until the merchant account and sandbox verification are complete.

## Email delivery and guest recovery

Set `EMAIL_OUTBOX_KEY` (64 hexadecimal characters representing 32 random bytes), `EMAIL_FROM` (a sender address approved by the email provider), `SMTP_HOST`, `SMTP_PORT` and, if required, `SMTP_USER` / `SMTP_PASSWORD`. SMTP uses TLS on port 465 or requires STARTTLS on other ports. `SMTP_INSECURE_LOCAL=true` works only with a loopback development inbox and is rejected in production. This uses [Nodemailer's SMTP transport](https://nodemailer.com/smtp) so the client's provider can be selected without changing booking logic. No external email is sent until configured.

Run the API with `EMAIL_WORKER_ENABLED=true` to deliver queued mail, or schedule `bun run notifications:deliver:built` after building the API. Multiple workers claim messages with PostgreSQL row locks. Delivery is at least once: if a worker crashes after SMTP accepts a message but before recording success, the message may be delivered twice. Stable message IDs and unique event keys reduce duplicate delivery. Email bodies are encrypted in PostgreSQL and removed after successful delivery. Keep the outbox encryption key available until pending messages are delivered; changing it before draining the queue makes those messages unreadable.

`POST /v1/booking-access/requests` accepts `{ bookingId, email }` and returns a generic `202` response plus a `recoveryId`, whether the details match or not. A matching booking receives an eight-digit code, valid for 15 minutes. Requests allow five per IP and three per booking in 15 minutes. `POST /v1/booking-access/verify` accepts `{ recoveryId, code }`, allows five wrong attempts per challenge, and returns `{ bookingId, accessToken, expiresInSeconds }` once. Verification is limited to 20 attempts per IP per 15 minutes. Successful verification revokes previous booking tokens and consumes every outstanding code for that booking. Checkout responses indicate `accessRecoveryRequired=true` when their original booking token has been revoked or expired. Frontend recovery inputs still need to be wired to these endpoints.

`GET /v1/admin/notifications` shows delivery metadata without email bodies or recovery codes. `POST /v1/admin/notifications/:notificationId/retry` requeues eligible failed messages and records an audit event. Recovery email contents are discarded once expired. Booking confirmation and support notices contain the booking reference and no access token; support message bodies remain in the authenticated conversation. SMS is not implemented.

## Admin and staff account maintenance

`POST /v1/auth/password` requires a current session, current password and a new team password of 12–200 characters. Staff also provide their current authenticator code; admins confirm with their password after normal MFA sign-in. Customer passwords retain the 16-character minimum. Every existing session is revoked, so the user must sign in again. Login and resets lock the same user row to prevent old credentials issuing a session during a concurrent reset.

`POST /v1/admin/staff/:staffId/reset-credentials` requires an admin session and `{ adminPassword, adminTotp, newPassword, resetTotp, note }`. The admin must reauthenticate, not merely present a session. With `resetTotp=true`, the response returns a new authenticator secret once; share it with verified staff through a secure channel. With `false`, the existing authenticator stays unchanged. Staff sessions are revoked, but hotel assignments and active/inactive status are preserved. This endpoint cannot reset another admin. Credential changes share a limit of ten attempts per acting account per 15 minutes plus the authentication network limit. Changes are audited without passwords or authenticator secrets; configured email receives a generic security notice only.

For a locked-out admin, the server operator can set `ADMIN_EMAIL`, a fresh `ADMIN_PASSWORD`, and `ADMIN_RECOVERY_CONFIRM_EMAIL` matching the exact target, then run `bun run recover-admin:built` (or `bun run recover-admin` locally). This resets only an existing active admin, revokes every session and prints the new authenticator secret/URI once. Run from a private terminal, store the secret securely and clear those environment variables afterwards. There is no public admin-reset endpoint. The account-management frontend still needs controls for these operations.

## Optional customer accounts

Guest checkout remains available without an account. The shared frontend now uses email/password login for all roles; admin/staff complete a separate authenticator step. Customer registration alone uses email verification. Apply migration `008_shared_login.sql` first. See [the shared login contract](SHARED_LOGIN.md) for endpoints, migration and testing.

The legacy `POST /v1/customer-access/requests` email-access endpoint is retained for compatibility. It accepts `{ email }` and returns a generic `202` plus `challengeId`. When SMTP is configured, a single-use eight-digit code is sent through the encrypted outbox. It expires in 15 minutes and permits five wrong attempts. Requests are limited to five per IP and three per email per 15 minutes; verification allows 20 per IP per 15 minutes. Disabled or privileged-email accounts return the same generic response without sending a code. Without configured email, registration/email-access returns `503`; existing password login and guest checkout remain available.

`POST /v1/customer-access/verify` accepts `{ challengeId, code }` and returns `{ token, expiresInSeconds: 28800, customer: { id, email, role: "customer" } }`. This creates an account only after email verification. Tokens are stored hashed. Concurrent verification has one winner; success consumes all outstanding codes for that email. `GET /v1/customer/me`, `GET /v1/customer/bookings` and `POST /v1/customer/logout` use this bearer session. Logout accepts `{ allSessions: false }` (default) or `true` to revoke every customer session.

Send the customer bearer session when creating a checkout to attach its eventual booking to that customer. The guest email must match the verified account. Existing guest bookings are **not** automatically exposed by matching email: `POST /v1/customer/bookings/:bookingId/claim` requires both the customer bearer session and the valid private guest credential in `X-Booking-Token`, with a matching verified email. Existing booking-detail/support endpoints accept either that booking's guest credential or its owning customer's active session. Admin/staff sessions are separate. Account revocation does not revoke independent guest booking credentials.

`GET /v1/admin/customers` lists account metadata. `PATCH /v1/admin/customers/:customerId` accepts `{ isActive }`; disabling consumes pending codes, erases queued sign-in email bodies, revokes sessions and records an audit event. Reactivation cannot revive an old code. There is no customer payment cancellation endpoint.

## Catalog, inventory and reporting

Admin hotel updates accept any nonempty subset of `nameAr`, `nameEn`, `nameTr`, `slug`, `city` (`makkah`/`madinah`) and `isActive`. Room-type updates accept the names, `maxGuests` and `isActive`. Changing room capacity applies to future holds, not accepted guest counts.

`PUT /v1/admin/room-types/:roomTypeId/inventory` accepts `{ from, to, allotment, priceHalalas }`. Endpoints are **inclusive**, with at most 90 days. All dates update in one transaction; if any date conflicts with held/booked/blocked rooms, the whole request fails with `409`, including rollback of its audit events. Single-day updates remain available. Prices are integer halalas per room per night, frozen in each hold.

`GET /v1/admin/bookings/:bookingId` provides guest details, quoted nights, payment references and the manual settlement entry, without credential hashes or provider card-source data. `GET /v1/admin/reports?from=YYYY-MM-DD&to=YYYY-MM-DD&hotelId=...` reports confirmed booking gross and manually allocated/settled hotel shares. Dates mean **booking creation in Asia/Riyadh**, not stay dates or bank settlement dates; missing hotel shares are counted explicitly. It is an operational summary, not bank reconciliation, a tax invoice or a transfer instruction. Demo figures remain demo figures.

Booking/customer/staff lists, audit events, support threads, notification metadata, exceptions, settlements and staff arrivals/departures accept `limit` (1–200, default 200) and `offset` (0–1,000,000, default 0). Responses preserve their collection property and add `{ pagination: { limit, offset, hasMore, nextOffset } }`. Filters apply before pagination. Ordering is deterministic but offsets can shift with new records; refresh the first page for live dashboards.

## Verified payment adapter

Configured `sk_test_`/`pk_test_` or `sk_live_`/`pk_live_` prefixes must agree with `MOYASAR_LIVE`; partial/mixed configuration fails closed. Browser confirmations require the checkout token and allow 60 provider lookups per IP per hour. Webhooks authenticate the secret and envelope mode before server-side retrieval. Neither path trusts a submitted payment status, amount or metadata. Network failures/malformed provider responses return generic `502` errors, without upstream error details.

Moyasar's [Fetch Payment](https://docs.moyasar.com/api/payments/02-fetch-payment) response does not document a required `live` field. The adapter relies on [matching API-key environments](https://docs.moyasar.com/api/authentication); an optional `live` field must also match. The [webhook envelope](https://docs.moyasar.com/api/other/webhooks/webhook-reference) supplies its own mode. Only minimal reconciliation fields are retained; card-source objects/tokens are discarded. Confirmation takes the same ordered inventory locks as new holds and rechecks expiry using database time **after lock waits**. Late paid callbacks go to manual review rather than overbooking released inventory.

## Local verification — 2026-10-03

TypeScript check/build, 12 unit tests and nine PostgreSQL integration tests passed against disposable UTF-8 databases. Coverage includes concurrent inventory/credential/migration operations, customer-code replay/expiry/limits, cross-customer access, secure guest claims, session revocation, date-range rollback/reporting, payment-expiry lock waits, encrypted notification/recovery delivery and simulated Moyasar transport/webhooks. Integration files run serially to isolate workers sharing the test email queue.

The rebuilt Node 22 container passed built-migration and production-mode HTTP smoke checks: healthy PostgreSQL connection, non-root runtime, no development tooling, authenticated private endpoints, allowed-origin enforcement, no mock route and real checkout disabled. A PostgreSQL custom-format backup restored to another disposable database with matching migration/booking/customer/audit counts and Arabic text. No backend has been deployed. Real merchant/card/3-D Secure tests and real email-provider delivery still require the client's credentials. See [the operations checklist](OPERATIONS.md) before launch.
