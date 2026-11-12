# Remaining implementation goal

Scope: finish locally implementable functionality; never enable live charging,
refunds, payouts or deploy without separate approval. Preserve the review DB.

## Implementation sequence

1. Customer profile, verified registration contact details, password change and
   email-code password recovery. Verify expiry, lockout, ownership and revocation.
2. Admin hotel descriptions, amenities and ordered photos with public publication
   independent of bookable inventory. Preserve the existing gallery as fallback.
3. Customer cancellation requests and admin review, with transactional inventory
   release and cancellation history. Never equate cancellation with a refund.
4. Refund and payout tracking, reauthentication, idempotency, reconciliation and
   local simulation. No invented hotel policies, shares, fees or bank details.
   Provider execution must be explicitly gated and safely handle uncertain results.
5. Remaining localization/role/mobile checks, regression tests and current docs.
6. Local email inbox for end-to-end registration and recovery, if Docker supports
   it. External SMTP/merchant acceptance remains a production prerequisite.

## Current state

- Customer profiles, verified registration details, password change/recovery and
  session revocation implemented; dedicated integration checks pass.
- Hotel descriptions, amenities, ordered images and separate presentation
  publication implemented; ownership/publication integration checks pass.
- Local Docker email inbox implemented and captured delivery verified.
- Cancellation requests, withdrawal, admin review/reauthentication, notices,
  history and transactional room release implemented. 6 cancellation tests cover
  ownership, request/decision retries, competing requests, last-room contention,
  staff arrival races and keeping payments/ledger/history unchanged.
- Refund drafts, admin password/MFA, per-payment reservation caps, retry binding,
  voiding, partial/full mock execution and uncertain-result reconciliation are
  implemented. Principal-payment refunds reduce the ledger allocation ceiling;
  duplicate payments remain independent. Real provider execution is disabled.
  Customers see only their owned booking's funding-payment results, never admin
  notes or another payer's extra attempt. No refund policy is inferred.
- Refund integration tests cover role/MFA/ownership, different-admin contention,
  full/partial retries, uncertain outcomes, duplicate payments, overlapping ledger
  allocation and live/provider gates. Arabic/English screens, empty credentials,
  an uncertain mock operation and customer history checked in a disposable DB;
  both mobile layouts fit a 390px viewport without horizontal overflow.
- Regression tests were rerun against a fresh disposable database after fixing
  the email retry test to select its own synthetic message, not a previous run's.
- Hotel payout batches, fixed snapshots, per-entry reservations, duplicate-safe
  retries, void/failure release, mock-only execution and evidence-bound uncertain
  reconciliation implemented. All mutations require current admin password/MFA.
  Settled simulation rows are excluded from manually-settled reporting.
- Ledger changes now require fresh admin verification and confirmation. External
  records require a unique reference and remain explicitly unverified operator
  records. Cancelled positive shares require explicit policy review; pending requests
  and unknown funding cannot be bypassed. Payout reservations prevent ledger edits.
- Role-filtered URL navigation preserves section/hotel/finance tab on refresh and
  language changes without persisting form or credential data. Browser review checked
  Arabic/English payout screens, an uncertain mock result, empty verification fields
  and mobile width; nested finance padding was removed after visual inspection.
- Current verification: 37 frontend, 18 backend unit/route, 24 remaining-feature,
  9 existing integration and 1 shared-login tests pass (89 total tested nodes).
  Frontend production build and both TypeScript checks pass.
- Finance notices/reports, final role/mobile checks,
  remaining documentation and the goal-wide completion audit remain OPEN.
- No live money movement, production deployment or user DB reseed performed.

## October 9 scoped admin review additions

- Admin action reauthentication and admin self-password changes now require the
  current password without a repeated authenticator code. Sign-in MFA remains;
  wrong explicit legacy codes fail. Staff self-password changes retain MFA.
- Cities are now a localized admin-managed catalog, referenced by hotels. Makkah
  and Madinah remain first; additional cities receive their own hotel groups.
  The city control no longer stretches to match the neighboring slug help text.
- Hotel photographs now support multi-file drag/drop, selection from the device,
  private uploaded-image library, draft previews, captions and gallery ordering.
  Files are validated/re-encoded, bounded and stored in a persistent Docker volume;
  the database keeps metadata/references. Published gallery references alone are
  public; cross-hotel uploads cannot be attached to another hotel.
- This entry supersedes earlier descriptions of repeated admin action MFA and
  URL-only photo editing. Broader paused-goal finance notices/reports remain open.
- Browser automation is unavailable in this session; these new controls still need
  manual Arabic/English/mobile visual review. No visual inspection is claimed.
- Current scoped verification: 41 frontend, 19 backend unit/route, 24 existing
  feature integration, 9 booking/recovery integration, 1 shared login, 6 new
  admin/city and 5 image-upload test nodes pass (105 total). Frontend production
  build and backend type checking pass. Review data is not used by these tests.
- Local Docker update verified: four services healthy on port 4177; 5 bookings
  and 8 hotels preserved. The new named image volume is mounted and writable;
  native WebP processing works in the Linux backend container. The backend
  production image also builds with the authoritative Bun lockfile; no production
  service was started or deployed.

## October 13 local feature continuation

- Preserved the newer discount/global-image/room-image draft in a separate Git
  checkout of `codex/backend-foundation` at `latest-features`. Production `main`
  remains clean and unchanged. The feature changes are uncommitted; nothing pushed.
- Fixed disappearing generated-discount confirmation by retaining the created
  code independently of the generic action notice. Codes are selectable for copying.
- Added exact SAR input parsing, friendly Arabic/English validation, explicit
  schedule/date/usage boundaries, effective code availability labels, and refresh.
- Added five frontend tests and repaired the disposable integration runner so it
  works inside the isolated Docker review stack. The admin regression test now
  accepts both explicitly disposable test-database prefixes, never the review DB.
- Verification: 49 frontend and 19 backend unit nodes pass; discount/media (7),
  remaining workflows (24), admin/city (6), images (5), shared login (1), and admin
  regression (6) nodes pass. Both type checks and frontend build pass.
- Review data remains 6 bookings, 9 hotels, 2 customer accounts. Browser automation
  initialization failed; manual visual review remains open. Finance notices/reports
  and the broader completion audit remain open; no live-money execution enabled.

## October 14 production-marketing integration and gallery refinements

- Local `codex/backend-foundation` now includes the six production posters,
  Turkish-only flight/bus services and hero copy, separate travel WhatsApp contact,
  current hotel map links and localized landing-card artwork. Booking/account
  flows, compact equal-height cards, hotel highlights and hospitality photos remain.
- Admin hero galleries accept one static image or 2–24 ordered images per language,
  rotating every five seconds. Flight/bus and optional offers galleries have the
  same capacity, are Turkish-only on the website, and have draft slider previews.
  Single-image logo/content positions remain limited to one. Saved media choices
  remain authoritative; a deliberate draft reset to built-in defaults is available.
- Hotel galleries have transparent image-sized frames and navigation eight pixels
  from the image edges. A prominent centered Pause/Play control sits above the
  photo; automatic switching is three seconds, with pause/motion/accessibility guards.
- Verification: 60 frontend checks, 19 backend unit checks, both TypeScript checks,
  frontend build and the complete 49-node isolated integration regression pass.
  Browser review verified Turkish rotation, pause/manual controls and mobile
  390px containment. Review database retained 6 bookings and 9 hotels.
- No production deployment, push, database reseed or live-money execution.

## October 14 optional hero background

- Added a separate admin-managed `hero-background` image position per language.
  One image covers the existing poster-side backdrop; no selection or a failed
  load retains beige. Arabic mirrors the side; mobile retains the lower-half layout.
- Admin has a private-file preview and explicit "Use beige background" draft
  reset. Saving publishes/removes references without deleting library files.
  Hero posters/slideshow are independent; no migration or data reseed required.
- Verification: 64 frontend tests, production build, backend type checking and
  eight isolated media/discount integration nodes pass. Live preview confirms
  beige fallback and unchanged hero images. Production remains untouched.

## October 14 explicit Update and cancellation-refund policy

- Financial ledger, refund, payout and cancellation forms have top Update/Discard
  controls. Edits are draft-only; password entry moves to the final confirmation.
  Cancel/Escape, collapse and leaving the form discard edits; payout discard
  clears selected entries. No timed unlock, stored password or global money batch.
- The last decided cancellation rejection blocks original-payment refund drafts
  and execution, including stale open forms. Filtering happens before pagination,
  and the server checks again under the shared booking lock. Pending/withdrawn
  requests cannot erase rejection; a later approval supersedes it. Unknown funding
  fails closed. Independent extra-payment refunds remain separate.
- Existing blocked drafts remain visible and can be voided to release reservations;
  completed history and evidence-bound uncertain reconciliation are preserved.
- Verification: 75 frontend checks, 57-node isolated API regression, both type
  checks and frontend build pass. New cases cover direct/stale requests, history,
  extra payments, later decisions, ambiguous funding and lock contention.
  Interactive admin QA awaits normal user MFA; no sign-in bypass or review-data
  mutation was used. Local-only changes; production checkout remains clean.

## October 14 optional multilingual services and offers

- Removed Turkish-only rendering for flight, bus and optional offer galleries.
  Arabic/English/Turkish each use their own saved photos, captions and localized
  service text. Existing Turkish defaults remain; no saved galleries are reset.
- Added explicit per-language Hide controls in the editor. Save & publish makes
  an empty gallery authoritative. Empty service cards, empty section blocks and
  their navigation links are omitted; an offer may appear alone. Turkish hero
  exploration falls back to hotels when no travel section is displayed.
- Flights/buses retain +90 554 749 01 37; hotel contacts remain unchanged. One
  image is static, 2–24 images retain the five-second slideshow. No migration,
  database reseed, saved artwork replacement or production deployment.
- Verification: 82 frontend checks, 58 isolated API regression nodes, frontend
  build and backend type checking pass. Includes optional single-card/offer-only
  rendering, Arabic direction, locale isolation and authorized API publication.
  Interactive admin editing still needs normal user MFA; it was not bypassed.

## October 14 realistic client-demo catalogue preparation

- Adjusted the demo source to reuse the six production hotels, real photos and
  bundled production marketing images, rather than invented hotel identities.
  Published local presentation edits are whitelisted; unrelated local-only test
  hotels, original database identifiers and private records are excluded.
- Added `bun run demo:catalogue`: read-only public loopback export into ignored
  `.demo/catalogue`, preserving empty galleries and copying only referenced public
  local uploads. Prepared six hotels and 28 existing hotel photos successfully.
- Dedicated tests cover real-asset reuse, allowed-field filtering, independent
  copies, intentionally empty galleries and rejection of remote/private paths.
  Source databases/artwork unchanged; public demo stack, ribbon, seed button and
  protected tunnel remain to be built (see DEV_DEMO_PLAN.md).

## October 14 running client demo and synthetic admin data

- Demo now uses only the checked-in production catalogue: six hotels, 28 hotel
  photos and production artwork. All manual review edits/uploads are excluded,
  even when they use a production hotel slug. Updated the snapshot generator.
- Restored the exact requested Arabic review hero to the production Verta poster,
  retaining its uploaded file and previous selection in the audit trail. Other
  original review records remain private and unchanged.
- Started isolated raha-demo PostgreSQL/image volumes, private test inbox,
  mock backend and built, gated frontend on port 4178. New demo-only credentials
  and authenticator enrollment are kept in ignored .demo/client-access.md.
- Added DEV ribbons and admin Demo testing / Seed demo data. Initial preview:
  120 synthetic customers, 600 bookings, 90 refunds, 25 payout batches and real
  images in the demo library. Dense profile adds 2,000 customers/10,000 bookings.
  Includes other admin sections; generation uses PostgreSQL generate_series,
  no additional Faker package. Additive/idempotent/transactional, bounded and
  explicitly unavailable on production/review or live-money/external-email modes.
- Published a temporary password-gated Cloudflare URL for client testing. Serves
  built assets/API only, no source/database/private inbox; access expires at
  October 14 08:58 Malaysia time. Details and stop command: DEV_DEMO_PLAN.md.
- Verification: 87 frontend checks/build, 66-node isolated API regression,
  backend/demo type checks and local/public gateway security checks pass.
  Restored hero visually verified. Actual demo admin UI awaits ordinary human MFA,
  not bypassed. Production unchanged; no push/live transactions/external email.

## October 14 seven-day demo renewal

- Renewed the existing demo access gate through October 21, 2026, 18:53:37
  Malaysia time, explicitly requested by the user. Existing passwords, MFA,
  catalogue, bookings and all Docker data volumes were retained; no reseeding.
- Replaced the withdrawn Quick Tunnel URL with
  https://civilization-maximum-narrative-system.trycloudflare.com.
- Added explicit 1–7-day renewal tooling and three passing tests for credential
  preservation, invalid durations and duplicate-expiry rejection. Restarts never
  automatically extend access. All demo services use restart: unless-stopped.
- Public and local gate/security/data-isolation checks passed. Quick Tunnel
  uptime is not guaranteed; computer/internet/Docker must remain available and
  recreating the tunnel changes its URL. Production and original review untouched.

## October 14 simplified client demo login

- At the user's request, isolated demo admins and staff now sign in with their
  existing email/password without the extra authenticator enrollment/code step.
  The outer private access gate and seven-day expiry remain; the public URL,
  credentials, stored authenticators and original database records were retained.
- Explicit demo-password-login flag requires the dedicated mock database,
  synthetic finance, internal Mailpit and an unexpired private gate. Unsafe
  configuration refuses startup; production/original review MFA is unchanged.
  Active accounts, correct passwords, role checks and login throttles remain.
- Added isolated admin/staff login tests, guard/expiry/disabled-account checks,
  audits and verification of normal session and seed-page access. Full disposable
  regression including dense seeding, frontend build and backend type check pass.
  Password-only login and gate isolation verified at local and public URLs;
  verification sessions signed out. No client-data reset, production push or OTP
  secret extraction. See DEV_DEMO_PLAN.md for current instructions.

## October 18 production-readiness hardening and audit

- Added guarded release builds and wired Vercel to them: demo mode, transient or
  insecure API hosts and enabled reservations without a configured API fail.
- Added read-only, secret-safe production configuration preflight with separate
  dark-launch and live-launch checks; updated environment templates and docs.
  Runtime rejects trust-all reverse proxies. Demo isolation/MFA safeguards remain.
- Added non-deploying GitHub verification workflow: frontend/API builds and tests,
  disposable PostgreSQL full regression, dense seeding and production-mode smoke,
  plus non-root production image/native WebP checks. Hosted CI awaits a reviewed
  commit/push; it has not run on GitHub.
- Fixed shared email-queue recovery test isolation without deleting fixtures.
- Verified locally: 89 frontend tests, 22 API unit/security checks, three renewal
  tests and 80 database test nodes across the combined suites, including 10k demo
  seeding. Guarded frontend build, API build/type check, compiled production smoke,
  production Docker build and non-root/native image processing all pass.
- Production checkout remains clean on main. No deployment, merge/push, new
  public exposure, live finance or production/customer-data mutation. Existing
  demo/review volumes were not reset. Launch remains blocked on hosting, real
  merchant/email acceptance, verified inventory, approved manual-vs-real finance
  workflow, backups/monitoring/load/security and final client/legal approval.
  PRODUCTION_READINESS.md is the current owner/action/evidence checklist.

## October 23 demo seed-control discoverability

- Inspected the running demo bundle: seed tools existed, but navigation was the
  last item in a long sidebar under the vague Demo testing label.
- Renamed to Demo data / Seeding (بيانات الاختبار (Seeding)), moved navigation
  immediately below Overview and added an amber header shortcut. The shortcut
  opens the tools only; password/acknowledgment confirmation remains mandatory.
  Controls remain hidden for staff and non-demo builds; API isolation unchanged.
- Updated Docker frontend copying for the release build validator dependency.
  Rebuilt and activated only the demo frontend; existing data/credentials/expiry
  retained, no seeding run. 90 frontend tests and type checking pass.
- Extended the demo login check to inspect the frontend served over HTTP, not
  only API availability. Demo instructions retain the current public URL.


## External launch gates (not locally provable)

Merchant approval and sandbox/live credentials; real payment/3DS/webhook
acceptance; approved cancellation/refund policy and hotel settlement agreements;
production sender/domain DNS; legal/tax/privacy wording; infrastructure,
production backup/restore and monitoring; final user acceptance and live approval.
