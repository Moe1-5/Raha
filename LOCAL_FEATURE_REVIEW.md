# Accounts, hotel content and cancellations — local review

The active feature checkout is on `codex/backend-foundation`, separate from
production `main`. The latest draft and its follow-up changes are currently
uncommitted here. Launch from:

`C:\mnt\c\Users\albad\desktop\company-project\Raha\latest-features`

```powershell
docker compose up --watch
```

- Website: http://127.0.0.1:4177
- Captured email inbox: http://127.0.0.1:8026
- Shared login: `/login`; customer registration: `/register`.
- Customer password recovery: `/forgot-password`.
- Admin: `/admin/ar/` or `/admin/en/`; staff: `/staff/ar/` or `/staff/en/`.

## Discount and media review (October 13)

1. Admin → Discount codes: enter a custom code, or leave it blank for automatic
   generation. Custom codes allow 3–32 English letters, numbers, underscores or
   hyphens; letters are normalized to uppercase. Set a percentage (1–90) or fixed SAR discount, optional maximum
   discount/minimum subtotal/hotel restriction, acceptance dates in your device's
   time zone, and a usage limit. Amounts accept at most two decimal places.
2. Submit. The generated code remains visible in a selectable success message.
   The list distinguishes available, scheduled, expired, disabled, fully used,
   and temporarily reserved codes. Refresh reloads server usage counts; schedule
   labels update every 30 seconds. These labels are informative: the server makes
   the authoritative decision at quoting and reserving time.
3. Customer → booking: enter the code before quoting/holding. Check the original
   subtotal, discount and payable total. Changing/removing the code invalidates
   the previous quote. The payable total must remain at least SAR 1.00.
4. A hold reserves a use until expiry; confirmation consumes it permanently.
   Later cancellation/refund does not make that use available again. Disabling
   a code prevents new discounted holds but does not alter an existing held price.
5. Admin → Website images: choose a site-wide position. Arabic, English and
   Turkish each have a separate upload area, caption/order editor, preview and
   save button. Upload from your device or select from the retained library.
   Saving a language does not publish or discard another language's draft.
   This menu contains no hotel-named or hotel-room positions. Hero accepts one
   static image or 2–24 images rotating every five
   seconds, independently per language. Up/down controls set the rotation order.
   Preview the slideshow before saving; hover/focus pauses motion, and reduced
   motion disables auto-advance. Offers and flight/bus image positions accept
   up to 24 images and are optional in Arabic, English and Turkish independently.
   Publishing images displays that language's section with localized text.
   "Hide this section for this language", then Save & publish, stores an empty
   gallery and hides it without deleting files or modifying another language.
   Empty flight/bus galleries hide their individual cards; with no services or
   offers, the whole block and its navigation links disappear. Offers may appear
   alone. Existing Turkish defaults remain; Arabic/English stay empty unless
   configured. Previously saved Arabic/English service or offer images now appear.
   Logos and other individual positions accept one image.
   Built-in defaults now match production: Arabic Verta hero, Turkish flight/bus
   hero, localized Verta/Rafahya cards, no expired National Day/September campaign.
   Existing saved image selections remain authoritative; use "Use built-in
   defaults", then save, to deliberately replace an older saved selection.
   This does not modify hotel/room galleries. Flight/bus inquiries use
   +90 554 749 01 37; room inquiries keep the existing contact number.
6. Hotel/room galleries use that hotel's image library. Site-level uploads and
   another hotel's files cannot be attached to a room. Unsaved uploads remain
   private; explicitly saving an empty gallery hides its image in that language.
7. Hotel photo slides advance every three seconds. Pause/Play is above the
   photograph. The transparent frame follows the displayed image width; arrows
   remain eight pixels inside its edges for portrait and landscape photographs.
8. Admin → Website images → Hero background (poster half): use the desired
   language's column to drop/select one site-library image, preview and save.
   This is separate from the hero slideshow. The background covers the existing
   poster-side region (mirrored for Arabic); its edges may be cropped to fill.
   Choose "Use beige background", then save, to remove the artwork without
   deleting the stored file. Unconfigured languages and failed image loads retain
   the original beige background. No database migration or production change.

October 14 verification: 82 frontend checks, the complete 58-node
discount/media and related isolated integration regression run, both TypeScript checks,
and the frontend build passed. Integration tests used a newly created disposable
database, not `raha_review`. Its 6 bookings and 9 hotels were unchanged. Browser
checks confirmed Turkish hero rotation, retained sections, image-relative arrows,
and hotel gallery pause/manual navigation. No production writes or live money.
The background increment also passed its eight-node isolated media/discount
integration run, including admin-only editing, one-image limits, locale isolation,
restart persistence and removal back to beige. The live preview retained its
existing hero poster and beige background; no saved review image choices changed.
The three-language editor's structural/isolation tests and build passed. Its
live admin visual check is pending user MFA sign-in; no authenticator secret was
read, MFA bypassed, or existing artwork changed for browser testing.

To rerun the disposable regression checks from this checkout:

```powershell
docker compose exec -T -e TEST_DATABASE_ADMIN_URL=postgres://raha:raha-local-only@postgres:5432/postgres backend bun run test:local-discount-media --regression
```

The helper accepts the Docker hostname only with the isolated local review
configuration. It creates and removes only its own randomly named test database;
it never reseeds the review database or deletes unrelated existing test databases.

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

Admin/staff password updates and admin-driven staff password resets now require
12–200 characters, not 16. Current-password verification has no new length
requirement; it verifies the existing password. Customer passwords and initial
staff account creation retain the 16-character minimum. Team sign-in MFA remains
required and password changes/reset still revoke the affected user's sessions.

Support messages and closing a conversation do not approve or reject a refund.
The selected policy instead blocks original-payment refunds after the latest
decided cancellation is declined. A later pending/withdrawn request cannot erase
that rejection; a later approval supersedes it. Independent extra payments are
not blocked. Unknown funding fails closed until reconciled.
There is no timed unlock or cross-form financial bulk update. Ledger, refund,
payout and cancellation forms now have Update and Discard controls at the top.
Required field validation runs before a final password confirmation opens.
Credentials exist only in that dialog and are not cached or persisted. Discard,
including dialog cancellation/Escape, restores the initial draft; collapsing its
details or navigating away also discards edits. A payout discard also clears its
selected entries. Failed saves show an error without publishing changes.
The 12-character team update boundary passed isolated API tests, including
wrong-password rejection, unchanged sign-in MFA and revocation of old sessions.
The complete 50-node disposable integration regression and build passed; no
password was changed on the review or production accounts.

### Manual review of Update and refund rejection

1. Open an editable ledger/refund/payout/cancellation form. Change fields without
   pressing Update: no save request is sent. Press Discard, collapse/reopen, or
   leave/re-enter the section: unsaved values should be reset.
2. Complete the required fields, press the top Update button and check the final
   dialog. Its password starts blank and has no new-password length minimum.
   Discard/Escape resets the draft. Confirm checks the current password on the
   server; sign-in MFA and individual financial-action authorization remain.
3. Decline a synthetic booking cancellation. Its original payment disappears
   from refund selection; a stale open form/direct request receives a conflict.
   Existing original-payment drafts remain in history with a blocking notice;
   they can only be voided, releasing the reserved amount. Nothing is deleted
   or refunded automatically. Completed history and evidence-based review of
   already-uncertain results remain available. Extra payments stay independent.
4. Automated verification: 75 frontend structural/logic checks, 57 isolated API
   regression nodes (including booking-lock contention), backend type checking
   and the frontend build pass. Interactive admin review still requires the user
   to complete the normal preview MFA sign-in; no authenticator was bypassed.
   No deployment, review-data reseed or live financial execution occurred.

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
7. For supported existing properties, expand "This hotel's homepage artwork
   (optional)" beneath its regular gallery. Card/poster, room, buffet and lobby
   homepage overrides now live here, under the selected hotel, rather than in
   Website images. Each uses independent Arabic/English/Turkish columns. Saved
   overrides are retained without a migration; no images are deleted. Ordinary
   property and room galleries retain their existing per-hotel upload library.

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
