# Client demo — production catalogue, synthetic activity

This demo is separate from production and the original raha_review database.
It uses the six checked-in production hotels and 28 real hotel photos, the
production posters, descriptions, amenities and branding. Manually inserted
review hotels, image choices, content edits, customers and accounts are excluded.

## Running demo

- Clean local demo: http://127.0.0.1:4178
- Admin seeding page: /admin/ar/?tab=demo or /admin/en/?tab=demo
- Temporary HTTPS: https://weekends-learners-cocktail-acts.trycloudflare.com
- November 1 update: hotel-specific email contacts, immediate confirmation and
  day-before reminders are available at /admin/ar/?tab=staff → Hotel booking
  emails. Existing staff accounts remain separate. Arabic/English/Turkish email
  templates are supported. Mail remains captured by local Mailpit, not Gmail.
  Additive migration 022 applied; 7 hotels, 1,801 bookings and 2 users preserved.
  Local/public gate, admin login, served email controls and settings API checks
  passed. No recipients were enrolled or real emails sent during deployment.
- Renewed November 1, 2026 (Malaysia time). The preceding Quick Tunnel stopped
  resolving and returned Unauthorized: Tunnel not found; it was replaced.
  Local and public gateway checks, admin password login, served frontend seeding
  controls and seed API access passed. No seed action was run.
- Current gate expiry: November 8, 2026, 14:53:01 Malaysia time (UTC+8)
  (2026-11-08T06:53:01.062Z). Existing credentials and data were retained.
  Earlier tunnel URLs are retired; Quick Tunnel uptime remains unguaranteed.
- Private access instructions: .demo/client-access.md. Share them privately, not
  in source control or in the public URL. They contain the separate site password,
  newly generated demo admin/staff credentials and NEW authenticator enrollment.
  The isolated demo now uses email/password-only admin/staff login at the user's
  request; authenticator enrollment is optional and not needed for demo sign-in.
  Production and the original review retain normal MFA; no secrets were extracted.
- Original review remains on port 4177 with its original manually entered data.
  Only its selected Arabic test hero was restored to the production Verta poster.
  The uploaded file remains; its previous selection is in audit action
  dev.restore_production_hero. No review customers/bookings/accounts were reset.

The link is a password-protected Cloudflare Quick Tunnel. The gateway serves only
the built demo and proxied API, not Vite/source files, database ports, .env files
or the private Mailpit inbox. A signed HttpOnly gate cookie permits the application's
separate bearer authentication. Cross-origin access is denied. The gate rejects
all demo traffic after expiry; stopping the tunnel withdraws the link immediately.
Keep the computer awake, connected to the internet, and Docker Desktop running.
All demo services now use `restart: unless-stopped` to recover after Docker restarts.
Quick Tunnels have no uptime guarantee and generate a different hostname when
recreated; the seven-day gate window does not guarantee seven-day URL availability.
For a stable hostname and dependable hosting, use a named tunnel/domain with an
always-on host instead. See https://developers.cloudflare.com/tunnel/get-started/quick-tunnels/.

## Seed button and data generation

Sign in to the DEMO admin (not the old port-4177 admin), then click the amber
**Demo data / Seeding** button in the header, or the second item in the sidebar
(Arabic: **بيانات الاختبار (Seeding)**). This shortcut only opens the tools; it
does not create any records. Choose a profile, acknowledge synthetic data and click
**Seed demo data**. The final confirmation asks for the current admin password.

If you were already on the six-digit-code screen, click Back and sign in again
with the same demo email/password. There is no code step for the demo now.
Password-only login requires DEV_DEMO_PASSWORD_LOGIN=true, all isolated mock-demo
guards, a private gate password and an unexpired access window. The server refuses
this flag in production, original review or unprotected/live configurations.
Correct passwords, active accounts, role checks, throttling and normal sessions
are still required. Demo logins are audited; stored authenticator secrets remain
unchanged. scripts/test-demo-login.mjs verifies login and seed access without
printing credentials and signs out its verification session afterwards.

- Preview: 120 customers and 600 bookings per run (already added at initialization).
- Dense: 2,000 customers and 10,000 bookings per run.
- Includes mock payments, nights, cancellation decisions, refunds, ledger entries,
  hotel payout batches/items, customer support, discount codes, synthetic notices
  and audit events. The image libraries contain real production images (47 files).
- Synthetic customers have DEMO names and example.invalid email addresses.
  Generated room types, prices, allotments, policies and hotel allocations are
  DEMO values, not genuine hotel inventory, pricing or contractual shares.
- No Faker dependency was added. Bulk data uses PostgreSQL generate_series,
  transactions and cryptographically random identifiers. Dense records test lists,
  pagination and workflows; they are NOT a concurrent load/stress test.
- Seeding is additive; no truncation/deletion/reset. A fixed run ID makes retries
  idempotent. Concurrent seeds are rejected; failed transactions roll back.
  Total synthetic bookings are capped at 30,000.
- Enabled only by explicit guarded flags in raha_demo (or isolated disposable
  test databases). Production/review, real payment configuration and external SMTP
  fail closed. Only authenticated active admins may seed, with current-password
  verification and throttling. Uploaded files are stored in a new demo volume.

Admin UI: src/portal/operations/DemoTesting.tsx
Generator: api/src/demo-seed.ts
Routes: api/src/routes/admin/demo.ts
Startup: api/docker/prepare-demo.ts
Ribbon: src/components/DevelopmentRibbon.tsx
Gateway: scripts/demo-gateway.mjs
Compose: compose.demo.yaml

## Commands

From the latest-features checkout:

```powershell
bun run demo:catalogue
node scripts/configure-demo.mjs
docker compose --env-file .demo/demo.env -f compose.demo.yaml up -d --build
docker compose --env-file .demo/demo.env -f compose.demo.yaml --profile share up -d tunnel
```

Configuration generation does not overwrite or rotate existing demo credentials.
Startup retains existing demo data; only an uninitialized database gets the baseline
and initial preview dataset. This uses new Docker volumes, not raha-local volumes.
Do not copy production secrets or enable live finance flags in this stack.

Stop sharing without deleting data:

```powershell
docker compose --env-file .demo/demo.env -f compose.demo.yaml stop tunnel
```

The gateway has a fixed expiry even if the tunnel is still running. A restart does
not extend it automatically. A new sharing session requires an explicit expiry
change and gateway recreation; never weaken/remove the access gate.

Only after approval for a new sharing window, renew existing access without
rotating credentials or reseeding the database:

```powershell
node scripts/renew-demo.mjs --days 7
docker compose --env-file .demo/demo.env -f compose.demo.yaml up -d --no-build
docker compose --env-file .demo/demo.env -f compose.demo.yaml --profile share up -d --no-build --no-deps --force-recreate tunnel
docker compose --env-file .demo/demo.env -f compose.demo.yaml --profile share logs tunnel
```

Use the new URL printed in the tunnel log. Three renewal tests and both local
and public gateway security checks passed after the October 14 renewal.

## Verification and limitations

87 frontend checks and the build pass. The complete disposable regression with
--regression --demo has 66 passing API nodes, including a 10,000-booking seed,
additive history preservation, idempotency, role/credential rejection, financial
consistency and seed-lock contention. Local and public gateway checks pass:
authentication required, no manual test hero/hotel, no source/secrets, forged
cookies and cross-origin traffic rejected. Both backend/demo type checks pass.

The restored local hero was visually checked. Browser-driven demo admin interaction
was not browser-driven. The demo's requested password-only login was verified
through both the local gateway and existing public URL; original MFA behavior
and isolated configuration guards passed regression tests.
No real money movement, real external email, production deployment or Git push.

