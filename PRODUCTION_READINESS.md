# Production readiness — October 18, 2026

## November 1 booking email update

Hotel email-only contacts now coexist with staff logins. Confirmed bookings queue customer and hotel-specific confirmations plus optional day-before arrival reminders (09:00 Saudi time by default). Same-day bookings receive immediate confirmation only. Admin controls are under Hotel staff → Hotel booking emails; no login is created for email contacts. See [delivery setup](api/BOOKING_EMAILS.md).

Verified: 105 frontend tests, 24 API unit checks, payment/admin/migration integration checks, and 14 final targeted email/cancellation/hotel-content/image-upload regression checks. Deterministic concurrency coverage checks cancellation/admin locking against each hotel writer. Updated isolated demo migration and frontend passed local/public gate and admin API smoke checks; its 7 hotels, 1,801 bookings and 2 users were preserved. No real Gmail messages, payments, refunds or production deployment occurred.

Gmail SMTP credentials, authorized hotel recipients and real delivery acceptance tests remain outstanding. Public legal pages/checkout policy acceptance, approved cancellation/refund terms, tax-inclusive pricing disclosure, invoicing responsibilities and applicable licence disclosures also remain launch gaps; see [Saudi launch review](SAUDI_LAUNCH_REVIEW.md). Existing VAT calculations and cancellation rules were not changed. The production decision below remains unchanged.

## Decision

**Not ready to accept real paid reservations yet.** The features are implemented
and locally verified, but external launch gates below are not completed or proven.
The existing marketing site can stay live independently; this is a separate,
larger release of the API, database, admin/staff portals and online booking.

Work is in `latest-features`, branch `codex/backend-foundation`. There are many
uncommitted feature files. No commit, push, merge, production deployment, merchant
operation or customer-data migration was performed in this audit. The production
checkout remains clean on `main`. Existing demo/review data was not reseeded.

## Implemented and verified locally

- Multilingual catalog/admin, real image libraries, per-language hero slides and
  backgrounds, rooms, inventory, booking, support, cancellations and discounts.
- Customer ownership and recovery, scoped hotel staff, password confirmation,
  session revocation, audit history and production admin/staff MFA.
- Demo seeding and demo password-only login are confined to the isolated demo.
  Production-mode checks confirm that demo seeding and mock checkout are disabled.
- 89 frontend tests, 22 API unit/security checks, three renewal-tool tests, and
  the full disposable database suite pass. The latter includes 80 test nodes,
  including a 10,000-booking seed, plus compiled production-mode smoke checks.
- Guarded frontend production build and API compilation pass. Production API
  Docker image builds; non-root runtime and native WebP processing pass.
- Added `production:check` preflight without secret-value output or network
  side effects. It checks environment separation, service secrets, image directory,
  approved origins, proxy settings, SMTP and a delivery worker/scheduler.
- Added `build:release`; Vercel uses it. It rejects demo builds, transient/local
  API URLs, and enabled reservations without an API connection. A relative API
  path requires explicit `RAHA_SAME_ORIGIN_API=true` and real hosting-side routing.
- Added `.github/workflows/verify.yml`: builds, unit tests, disposable PostgreSQL
  regression, production smoke and actual API image checks. It has no deploy or
  payment permission. Hosted CI has NOT run: these files have not been pushed.
- Corrected the recovery test's shared-queue isolation without deleting fixtures.
  Added runtime rejection of trust-all reverse-proxy configurations.

Verification note: Docker stopped after the successful test/build/image runs.
An additional final container preflight invocation could not run because the
Docker engine was unavailable. This does not constitute a failed application
test, but no claim is made that the local demo is currently running or that the
new checks were deployed to it. The source preflight and its tests remain local.

## Remaining launch gates

| Gate | What is required | Owner / evidence |
| --- | --- | --- |
| Hosting | Permanent HTTPS API host, separate production PostgreSQL, persistent image disk/object-storage design, frontend API URL and exact CORS/proxy settings | Choose host/account/domain; verify deployed health and routing |
| Payments | Approved merchant account, complete sandbox/live credentials, registered HTTPS webhook, successful/failed/abandoned 3DS, duplicate/late callback and outage checks | Client/provider access; reconcile real sandbox records with merchant dashboard |
| Email | Real sender provider, domain authentication, private outbox key, active worker or scheduler; confirmation, registration and recovery delivery | Provider credentials and DNS access; successful inbox/recovery tests |
| Business data | Verified real hotel contracts, room types, nightly prices, inventory, staff assignments and settlement shares | Admin/client approval; no demo/test records, fake prices or test accounts copied |
| Refunds/payouts | Approved cancellation/refund/settlement workflow and responsible operator | Current app simulates execution; use an explicitly approved manual process or separately implement/test real provider execution |
| Operations | Scheduled database AND image backups, separate restore drill, secret/key recovery, alerts, incident owner, rollback procedure and realistic load/security review | Hosting/operator setup and recorded restore/load/alert results |
| Release approval | Client mobile/desktop acceptance in AR/EN/TR, approved policy/privacy/tax wording and contact details, reviewed immutable release commit/image, green CI | Client/operator sign-off; explicit go-live approval |

Dense seeding tests data volume, pagination and workflows, **not concurrent load**.
Local SMTP/Moyasar simulations do not prove external deliverability, real card
acceptance, 3DS or webhook reachability. `/health` checks connectivity, not every
migration, file backup or external integration. Setting an image path does not
prove the hosting disk is persistent. A declared scheduler is not proof it runs.

### Important scope distinction

Creating/approving a refund draft or recording a ledger entry is not moving money.
Real refunds and direct hotel transfers are intentionally disabled. Do not promise
automatic refunds/payouts to clients until a real integration has been implemented
and accepted. A manual financial workflow may be sufficient only if the business
explicitly approves and staffs it; this audit does not choose that policy.

The simplified demo sign-in is not the production sign-in. Production keeps MFA
and must not use demo credentials, seeding flags, a DEV ribbon or a temporary tunnel.

## Repeatable local checks

From the feature checkout:

```powershell
bun test tests
node --test scripts/renew-demo.test.mjs
bun run build:release
```

From `api/`, with dependencies installed and a dedicated local PostgreSQL test
administrator URL targeting `/postgres` (not the application database):

```powershell
bun run typecheck
bun run test
bun run test:local-discount-media --core --regression --demo --production-smoke
bun run build
```

The integration runner creates and removes its own random
`raha_remaining_test_*` database. Never aim integration files at production.

## Staging first; production only after approval

1. Select the hosting/provider accounts. Provision **separate staging and
   production** databases/storage/secrets. Do not reuse `.demo/demo.env`,
   `api/.env`, `compose.yaml` or `compose.demo.yaml` as production configuration.
2. Review and commit the intended feature changes, exclude private files and
   screenshots/test artifacts, run CI, build/tag an immutable API image and record
   the compatible migration set. No automatic deployment was added.
3. Deploy staging with merchant TEST credentials in a non-production staging
   environment and all demo/mock/seeding/password-only flags false. Current
   production payment mode intentionally does not allow sandbox charging.
   Perform real provider/email/client acceptance there before live configuration.
4. Configure the future production service privately with `NODE_ENV=production`,
   exact HTTPS origins, dedicated database, private booking secret, persistent
   `IMAGE_UPLOAD_DIR`, real SMTP/outbox key and email delivery. Trust only actual
   proxy addresses. Keep live flags false during initial deployment.
5. Run the read-only preflight in that configured runtime:

   ```text
   node dist/cli/production-readiness.js
   ```

   It exits nonzero on configuration blockers. Passing it is not launch approval.
6. Back up the target before release. Run `node dist/cli/migrate.js` as a release
   job. Do not start a mismatched application if migration fails. Bootstrap the
   real admin through a private one-off operator task; enroll MFA, then remove
   bootstrap/recovery password settings from the running service.
7. Import/verify only real published content, room/rate/allotment data and accounts.
   Never copy the demo database. Keep images backed up alongside database metadata.
8. After explicit live approval, supply the matching live keys and webhook secret,
   enable both live flags and rerun preflight with `--launch`. Publish the frontend
   with `VITE_API_BASE_URL` pointing at the permanent API and reservations enabled.
   Confirm a real booking and operating procedures under controlled supervision.
9. Observe errors, failed mail, inventory conflicts and payment exceptions. If
   pausing sales, stop new checkout at the approved ingress/application boundary;
   retain reconciliation access for already initiated payments. Do not blindly
   switch payment mode or reverse migrations while payments are in flight.

Backups/monitoring, signed business policies and provider acceptance require
external access; they cannot be marked complete from local source inspection.
