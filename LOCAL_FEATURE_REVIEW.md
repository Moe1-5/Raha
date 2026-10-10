# Accounts, hotel content and cancellations — local review

Launch from `C:\Users\albad\Desktop\company-project\Raha`:

```powershell
docker compose up --watch
```

- Website: http://127.0.0.1:4177
- Captured email inbox: http://127.0.0.1:8026
- Shared login: `/login`; customer registration: `/register`.
- Customer password recovery: `/forgot-password`.
- Admin: `/admin/ar/` or `/admin/en/`; staff: `/staff/ar/` or `/staff/en/`.

The local inbox uses the official Mailpit Docker image pinned to v1.31.4.
See https://mailpit.axllent.org/docs/install/docker/ and
https://github.com/axllent/mailpit/releases/tag/v1.31.4.
It does not send real email. Never use this review Compose file in production.

## Customer review

1. Register a unique test email, name, phone and 16+ character password.
2. Open the local inbox and copy the eight-digit registration code into the site.
3. On `/account`, edit the profile. Verify that the admin customer card/search
   shows these details even without a reservation. Existing guest details must
   remain unchanged; the account holder and the hotel guest may differ.
4. Change the password with the current password. All devices must be signed out.
5. Try forgotten-password recovery using the local inbox; sign in using the new
   password. The old password and old sessions must no longer work.
6. Verify incorrect, reused and expired codes fail. Unknown and staff/admin email
   requests use the same neutral response and do not reset privileged accounts.

Email changes and self-service staff/admin recovery are deliberately not enabled:
they require separate identity-verification flows, not ordinary profile editing.

## Hotel review

1. Admin → Hotels & rooms: choose a hotel. Edit descriptions in Arabic, English
   and Turkish, amenity labels and photo captions.
2. Drag JPEG, PNG or WebP files into the upload box, or choose files from your
   device. Each must be non-animated, at most 5 MB and 20 megapixels. The server
   validates and re-encodes them to WebP (maximum 2400px, without enlarging),
   strips original metadata and deduplicates identical normalized images.
   Existing photographs and URLs remain compatible; new photos use file upload.
   Open the uploaded-image library to restore an image removed from the gallery.
3. Use up/down arrows to reorder photographs; the first becomes the card cover.
   Remove photographs or amenities and preview the gallery before saving.
4. Save; open `/book`, the hotel details and the landing page hotel cards to
   check the saved names/content. Explicitly empty galleries do not restore old
   photos. Marketing hero/promotional artwork is independent of hotel content.
5. Publish a new hotel to show its details without enabling booking. Booking
   activation remains separate and still requires configured room types/rates/
   allotments. Disable booking before unpublishing a hotel.
6. In Cities & destinations, add the Arabic/English/Turkish display names and
   unique English URL identifier. New cities appear in hotel forms and their own
   customer hotel groups. Adding a city never creates inventory or activates booking.

### Image storage and backup

Docker stores image files in the persistent `raha-local_raha_hotel_images` volume,
mounted at `/app/uploads`. PostgreSQL stores the hotel ownership, file identifier,
dimensions, hash and size, plus gallery captions/order in hotel content—not image
bytes. Container rebuilds/restarts do not delete either named volume. **Do not use
`docker compose down -v`**: it deletes image and database volumes.

Uploads are immediately retained in the private hotel image library; only images
in a saved gallery of a published hotel are public. The editor previews drafts
with authenticated requests, without putting session tokens into image URLs.
Removing an image from the gallery does not delete its stored file. This prevents
accidental irreversible removal; each hotel has a 100-image retained-library cap.
An administrative purge/retention workflow is not included in this change.

For a non-Docker development server, the default storage is `api/uploads`, ignored
by Git. Set an absolute `IMAGE_UPLOAD_DIR` to choose persistent storage; production
uploads require it explicitly. Back up/restore the image files and database together.
This local implementation has no object-storage integration or production backup
verification. Before hosted/multi-instance production, choose a private object
storage provider and retention/backup policy, then implement the adapter. No cloud
keys, public bucket or external uploads are assumed.

### Admin verification

Admin action confirmations and admin self-password changes use the current admin
password, without repeatedly asking for authenticator codes. Sign-in still requires
the second factor. A production authenticator code is generated in the authenticator
app enrolled with that account's secret; it is not sent by SMS or email. Provisioning
and recovery must be completed securely before production. Staff own-password changes
retain second-factor verification. Staff/admin sessions are revoked after credential
changes; wrong, inactive or expired sessions still fail. Legacy callers supplying
an explicit authenticator code must supply a valid one.

Known marketed properties gain presentation-only database records when migration
012 runs. They remain non-bookable unless previously activated. Existing rates,
rooms, bookings and user-created hotel changes are preserved.

## Cancellation review

1. On `/account`, open an owned booking (a signed-in linked account or private
   guest booking credential is required; matching email alone grants no access).
2. Submit a reason in Cancellation requests, review the confirmation, then send.
   Your booking remains confirmed and rooms remain reserved pending a decision.
3. Withdraw the pending request if needed. Past requests and decisions stay visible.
   Customer history shows the 20 most recent requests for a booking.
4. Admin → Reservations → Cancellation requests: filter by request status/hotel,
   expand booking details inline, and open Review and decide.
5. Approve or decline with a customer-visible explanation, your current admin
   password, then confirm the decision.
6. Approval changes only an unarrived confirmed booking to Cancelled. It releases
   all reserved nights safely, retains the original price/night/payment history,
   and prevents a later staff check-in. Declining does not change the booking.
7. Reload customer history to see the decision; review cancellation notices in the
   local email inbox and admin Notifications/Audit trail. Approved/withdrawn/
   declined decisions are final; retries with identical input do not duplicate them.

Cancellation is not a refund. No amount is promised or automatically transferred.
The admin must use the approved business policy, not a policy invented by the app.
Check-in/no-show/checked-out bookings require support review rather than this
unarrived cancellation flow. Paid ledger entries are not erased or automatically
settled. Positive hotel settlements for cancellation-pending/cancelled bookings
are blocked until a financial reconciliation workflow is available.

## Refund review

1. Admin → Payments & ledger → Refunds → Select payment to refund. Review the
   provider/reference, original amount, already refunded and reserved amounts.
   Identify the booking's funding payment separately from duplicate/extra payments.
2. Prepare a refund using an explicitly approved amount and reason, your current
   admin password, then review the confirmation. A draft
   reserves that amount; it does not refund money. Draft amount/reason are immutable.
   A repeated request with the same key/input reuses the existing record.
3. In Refund history, expand a draft and explicitly choose an action. Void releases
   its reserved amount. Run local simulation is available only for mock payments
   with the development simulation flags enabled. It NEVER contacts a provider.
4. Choose simulated success, confirmed failure or uncertain. Partial successes
   preserve the payment's paid status; full success marks the mock payment refunded.
   The original booking price, reservation status and historical ledger stay intact.
5. Uncertain results keep their funds reserved. Do not execute them again or guess
   the result. Reconcile using the displayed simulation reference, a reviewed result,
   evidence note and fresh admin verification. An identical reconciliation retry
   is safe; conflicting outcomes are rejected. Failed results release the reservation.
6. On `/account`, open the owned booking and review Payment refund history. A local
   simulation is explicitly labelled as NOT a bank refund. Matching email alone
   grants no access; admin draft reasons/reconciliation notes are not customer-visible.
7. Review Audit trail for the actions. It never includes passwords or MFA codes.

Refunds are not automatic cancellation refunds. The admin must apply an approved
business policy per case. Principal refunds cannot consume already allocated hotel
shares: lower/reconcile an editable ledger share first. Settled shares are immutable;
do not invent a clawback. Ledger allocations also cannot exceed the unreserved
balance after refunds. An independent duplicate payment refund does not reduce the
original booking's funding balance. Ambiguous legacy funding is not guessed.

Docker enables `DEV_FINANCE_SIMULATION=true` only in the isolated review stack.
Production rejects that flag; provider credentials/live flags also block simulation.
Live execution is disabled regardless of credentials. Actual refund-provider
acceptance and explicit approval remain external launch gates.

## Still being built under the goal

Financial notices/reports; remaining role/mobile/localization
regression work and the final goal-wide completion audit.
No automated live money movement or production deployment is enabled by this
increment. Business cancellation policies, actual hotel settlement shares, banking
information and external provider acceptance cannot be invented locally.

## Hotel payout batches and safer ledger updates

1. Admin → Payments & ledger → Settlement ledger: record the hotel's approved
   share, not an invented commission percentage. The balance shown excludes refunds
   and refund reservations. Current admin password and a confirmation are required.
   Positive allocations with ambiguous funding are blocked, not guessed.
2. For a cancelled booking, explicitly confirm that cancellation terms and the
   approved hotel share were reviewed; document the evidence. A pending cancellation
   still blocks a positive hotel share. Zero shares need no invented policy.
3. Choose one hotel above the panel → Hotel payout batches → Prepare hotel payout.
   Select 1–100 eligible recorded shares, enter approval evidence and fresh admin
   password, then confirm. The server recomputes the amount, reserves the exact
   entries and rejects double reservations, mixed hotels and stale selections.
4. Batch history shows the booking references and fixed item amounts inline.
   A draft may be voided, releasing its shares. Execution is MOCK-ONLY and never
   contacts a bank/provider. Choose success, confirmed failure or uncertain explicitly.
5. Simulated success marks the related ledger rows settled with simulation mode.
   The original booking gross is preserved, and the report's manually-settled amount
   excludes simulated transfers. Failure releases the shares; uncertainty keeps them
   reserved and blocks edits, voiding or another transfer until reviewed.
6. Reconcile an uncertain mock result with its displayed reference, evidence note,
   explicit terminal result and fresh verification. Do not guess. Matching retries
   return the existing result; conflicting terminal decisions are rejected.
7. Recording an externally completed settlement requires a separate, unique
   transfer reference plus verification. It remains an OPERATOR RECORD, not bank
   verification or a transfer command. Settled records remain immutable.

The operations section, selected hotel and finance subsection now survive refresh
and `/admin/ar/` ↔ `/admin/en/` navigation. Only whitelisted navigation identifiers
appear in the URL; no passwords, authenticator codes, notes or guest details.
Backend authorization still enforces role and staff assignments, independent of URL.

Tests use separate disposable `raha_remaining_test_<hex>` databases. The optional
`api/src/cli/payout-review.ts` helper is restricted to synthetic payout fixtures in
those databases and cannot read normal application/review accounts.
