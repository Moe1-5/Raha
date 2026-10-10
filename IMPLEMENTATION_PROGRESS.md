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

## External launch gates (not locally provable)


Merchant approval and sandbox/live credentials; real payment/3DS/webhook
acceptance; approved cancellation/refund policy and hotel settlement agreements;
production sender/domain DNS; legal/tax/privacy wording; infrastructure,
production backup/restore and monitoring; final user acceptance and live approval.
