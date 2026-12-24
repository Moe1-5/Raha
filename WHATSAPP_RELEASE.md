# WhatsApp reservations release

Branch `release/whatsapp-reservations` in the separate `whatsapp-release` checkout. Start from a staging API and an empty or sanitized staging PostgreSQL database. Use two hotels, one active room type per hotel, a few future dates priced in SAR, one admin, one customer, and staff assigned to just one hotel. Give one hotel an email recipient. Use a local inbox or authorized test recipients.

## Reservation flow

1. The guest chooses the hotel, dates, rooms and guests, checks availability, enters contact details and saves the quote.
2. The API stores a draft with a reference and the priced stay. Saving the draft releases the temporary hold. The draft can be confirmed through the end of the check-in day in Saudi time.
3. The guest opens WhatsApp and sends the prefilled quote to the configured business number. It includes the reference, guest name and contact details, hotel and room type, separately labelled arrival/departure dates, nights, room/guest counts, applicable discount and quoted stay total. The message is localized in Arabic, English or Turkish and states that the request awaits confirmation. Checkout and booking access tokens stay private. Authenticated checkout recovery rebuilds pending messages from saved server details.
4. The admin finds the reference under **Reservations → WhatsApp requests**, checks the off-site payment arrangements and confirms. Confirmation rechecks inventory, room eligibility and the quoted discount. A conflicting request stays pending. The quoted room price is preserved, so review the displayed amount before taking payment.
5. The same reference becomes the booking reference. The guest can check status in the checkout tab. A signed-in customer can see a confirmed reservation in **My bookings**. A guest on another device can recover it there using the reference, booking email and emailed code.

The booking record confirms the stay. Payment collection, receipts, refunds and hotel transfers for WhatsApp reservations are handled by the business outside the app. The system creates no gateway payment or payable settlement entry for these bookings.

## Acceptance test guide

Use Arabic, English and Turkish on mobile and desktop for the public booking path. Mark the outcome of each test and keep the test reference or a screenshot of any failure.

### Pilot contacts are test-only

The current pilot sender/admin (`dev.mohammedmusleh@gmail.com`), hotel recipient (`albadanimohammed7@gmail.com`) and WhatsApp destination (`+60104228944`) belong to the developer and are authorized only for testing. Use another developer-controlled customer inbox if possible, so guest, hotel and admin messages are easy to distinguish. Their successful delivery does not approve the client company's production sender or recipient lists. Before launch, replace these with the client's approved settings and repeat a controlled delivery test. Do not copy the pilot database, accounts or secrets into production.

Use a new booking with current/future Saudi dates. Old arrival-day links expire at midnight on their original arrival date. While the temporary demo access gate is enabled, its shared password still applies before the private hotel link opens.

After automated checks pass, the user/client must still complete the three browser journeys below and confirm that actual inbox messages, mobile layouts and operations match expectations. Automated SMTP-capture tests do not prove delivery to an actual mailbox or its Spam placement.

### Local QA snapshot — 28 November 2026

- Frontend: 108 tests passed across 31 files.
- API/unit/HTTP guards: 29 tests passed, including the empty-command parser and the staff-link request header.
- Disposable PostgreSQL suites: 83 test nodes passed across reservations, email links, accounts, media, support, cancellations, finance, migrations and dense-demo isolation. The pilot database was not reset.
- Compiled production-mode smoke checks passed with WhatsApp mode enabled and with checkout disabled.
- The configured Gmail SMTP connection was verified without sending additional mail. Six hotels still use the developer's test hotel inbox; the developer's admin account has separate confirmation/check-in preferences enabled.
- These results do not establish inbox placement, client acceptance, concurrent load capacity, backup/restore readiness or deployment on a real hosting server. The hosting account is pending verification. Container image validation remains pending while the local Docker engine is unavailable.
- At this snapshot, image uploads used the configured filesystem directory. The 10 December R2 update below records the subsequent implementation and local activation.

### R2 storage update — 10 December 2026

The API now supports private R2 image storage for hotel, room and site/offer uploads. Existing image URLs, normalization and publication checks are preserved. Migration `027_r2_image_storage.sql` records the storage provider/key per image, so existing filesystem records are not silently reinterpreted as cloud images. See [R2 storage setup and migration](api/R2_STORAGE.md) for configuration, the live upload/read/delete probe, and verified migration of approved existing images before deploying without a local image volume. Automated tests do not establish live bucket connectivity; that remains a separate credentialed check.

Live activation was subsequently verified on 10 December against the private `raha-photos-production` bucket: upload, read, SHA-256 verification and deletion passed. A private backup of the isolated local pilot database was taken, migration `027` applied, and the local API started with R2 selected. Hotel, user and booking counts were preserved; the pilot had no uploaded-image records requiring transfer. A real authenticated API upload and WebP preview passed, while anonymous access to the unpublished image returned 404. The temporary image/object and verification session were removed. Credentials are stored only in ignored private environment files. The public pilot access window remains expired; this is not a Railway or production deployment.

### Three main journeys

1. **Guest → reservation team → confirmed booking.** In a clean browser, select a hotel and a two-night stay, apply a valid discount, enter a test email and save the quote. Check that the WhatsApp message shows the same reference, dates and SAR total, then send it to the staging team's number. The admin finds it under **Reservations → WhatsApp requests**, reviews the external payment arrangements and confirms it. Refresh the guest checkout tab, open **My bookings**, and recover the same booking in a second browser using the emailed code. Check the confirmation email, inventory and hotel notification. Repeat the confirmation request and verify one booking and one customer confirmation in the outbox.
2. **Admin → staff → last-room conflict.** Publish a test room with one room available and set a nightly rate. Save two drafts for the same dates, then have two admin sessions try to confirm them. One must succeed and one must report unavailable inventory. The losing draft should remain pending. Check the assigned staff arrival list and use a second hotel's staff account to verify access is denied. On the arrival date, check the winning guest in and then check out, or use a separate booking for the no-show test.
3. **Guest support → cancellation → email recovery.** Open a confirmed booking, start a support thread and verify the admin reply. Request cancellation and approve it from admin. Confirm the booking shows cancelled, the room becomes available and the hotel receives the applicable update. Run a second booking with cancellation rejected and confirm it remains active. During staging, simulate an email delivery failure, restore the test connection and retry the notification. Verify a wrong or reused recovery code cannot open a booking.

### Feature checklist

Run `bun test tests` in the checkout root. From `api`, run `bun run test` and `bun run test:local-discount-media --core --regression --demo --production-smoke` with a dedicated local PostgreSQL test administrator URL in `TEST_DATABASE_ADMIN_URL`. The integration runner creates and drops its own disposable database.

| Feature | How to test and what to expect |
| --- | --- |
| Public site and navigation | Switch languages and open home, hotel directory, hotel detail, booking, account and contact links. Check Arabic layout direction, mobile menus, galleries, visible images and WhatsApp destination. |
| Cities, hotels, rooms and content | Add a city, hotel and room type with three-language names. Publish, update and unpublish them. Confirm the public list and direct links reflect the changes. Test hiding a room and searching its former dates. |
| Hotel photos and site offers | Upload a valid image, order it, update its alt text and publish it. Try an invalid format or oversized file. Confirm private drafts stay private, public images load, and expired offers disappear. Restart staging and verify images persist. |
| Inventory and rates | Set nightly allotments and rates for several dates, including a rate change. Search across those dates for one and several rooms. Block a room as assigned staff and verify availability decreases. Try lowering allotment below occupied capacity. |
| Availability and guest form | Try past and invalid dates, checkout before arrival, excess guests and sold-out inventory. Change dates after a quote and recheck. Verify multiple rooms, dates and the SAR total on a valid quote. |
| Discounts | Try percentage and fixed codes, minimum spend, wrong hotel, inactive/expired and usage-limit cases. Verify displayed subtotal and total. Save two drafts with a one-use discount and verify only one can confirm at that price. |
| Guest quote and WhatsApp | Save a request, refresh checkout, and open WhatsApp. Verify the business number, reference, hotel, room, dates, room/guest count and amount. Close WhatsApp and reopen from checkout. Verify the draft stays pending and the room remains available to other guests. |
| Admin review and stock races | Find the quote by reference and hotel. Verify a staff or customer login cannot approve it. Try confirming two drafts for one remaining room at the same time. One succeeds. Retry the successful request and verify one booking and one confirmation email. Change stock or invalidate a discount before confirming to verify the conflict is reported. |
| Confirmed lookup and privacy | Check status in the original checkout tab. Open the same booking in the owner's account. On a different browser, recover a guest booking with the correct email and code. Try an incorrect email, expired/reused code and another customer's reference. Details must require authorization. |
| Customer and staff accounts | Register a customer, verify email, sign in, sign out, update profile and reset password. Verify expired credentials and revoked sessions fail. As admin, create and disable a staff user and change hotel assignment. Verify admin MFA and cross-hotel access boundaries. |
| Hotel front desk | Confirm a booking, then check the assigned hotel's arrival list and exercise check-in, checkout and no-show on applicable Saudi dates. Verify pending quotes never appear as arrivals and another hotel cannot access the stay. |
| Customer email | Confirm a quote and inspect the outbox and inbox. Verify the reference, guest, hotel, room, dates, counts and **Booking total** wording. Test confirmation, recovery, support reply, password reset and cancellation messages with authorized recipients. |
| Hotel email recipients and reminders | Configure recipients for one hotel with distinct languages. Confirm reservations at both hotels and verify only matching recipients receive details. Test the 09:00 Saudi day-before reminder, same-day behavior and cancellation before delivery. Remove a recipient and verify queued notices are skipped. |
| Separate admin emails | Under Notifications, save the current admin's booking-confirmed and guest-checked-in preferences and language. Confirm a booking and record arrival. Verify separate notices reach only subscribed active admins, with the correct booking, hotel and Saudi event time. Adding an admin to hotel contacts is not required. |
| Email-only hotel check-in | Enable arrival-day links for the selected hotel. On arrival day, open its email, review the guest details and confirm arrival in the page dialog. Opening the link alone must keep the booking confirmed. After confirmation, verify the staff page and admin panel show checked in, and the subscribed admin receives the arrival email. Repeat the action and verify no second event notice is queued. The normal staff-account check-in must also work. |
| Support and cancellations | Open a support conversation as the guest. Reply as admin and view it as the guest. Request cancellation, then test approve and reject separately. Verify cancellation updates inventory and sends eligible notifications. Reconcile any external refund with the operator. |
| Finance, reports and audit | Verify the confirmed stay appears in reservations and reporting, and approval records the admin actor. Verify the quote creates no gateway payment, payment exception, refund balance or payable settlement. Test existing gateway refunds, exceptions and payout controls in the isolated payment demo with mock data. |
| Deployment and recovery | Apply migrations to a disposable copy, run preflight, check HTTPS and API health, test role authorization from the deployed frontend, and exercise email retry. Back up PostgreSQL and images, restore them to staging and verify a saved quote and a confirmed booking. |

### Failure cases

| Trigger | Expected result |
| --- | --- |
| Submit past, impossible or reversed dates, excess guests, or a stay with missing nightly inventory | The request fails validation or availability. The system creates no confirmed booking. |
| Change dates, rate, room count or discount between search and checkout | Recheck the price. The saved quote must use the server's calculated total. A changed or unavailable discount at confirmation requires a new quote. |
| Refresh during checkout, double-click Save, or retry after losing the response | A retry with the same key and details returns the same reference. Reusing the key for different details is rejected. |
| Close WhatsApp without sending, or use a browser without a WhatsApp session | The saved quote remains pending. The checkout tab can reopen the prefilled message, and pending quotes leave the room available. |
| Try to confirm a draft after its Saudi check-in day, deactivate its room, or use up the last room with another booking | Confirmation fails. Verify that inventory, the booking list and confirmation emails reflect only successful reservations. |
| Try admin confirmation as a guest, customer or hotel staff member | The API denies access. A different hotel cannot see the stay using its staff account. |
| Open a booking with only the reference in a fresh browser | Details stay private until the owner signs in or proves access by email. Test the wrong email, wrong code, expired code, reused code and too many attempts. |
| With the staging worker configured, simulate an SMTP rejection and then restore the test transport | The booking stays confirmed. The outbox reschedules failed attempts and shows a failure when the retry limit is reached. Retry through Notifications when eligible and verify receipt. Use a new recovery request if its code expired. |
| Upload a corrupt, unsupported or oversized image, then request an unpublished file as a guest | Invalid uploads are rejected and guests cannot retrieve unpublished images. Verify a published image still loads after the API restarts with the same volume. |
| Reject a cancellation, try a duplicate cancellation, or race cancellation against check-in | Verify a rejection leaves inventory occupied, a duplicate does not release it twice, and incompatible operations cannot both succeed. |
| Open a private check-in link before arrival day, after expiry, after disabling its hotel's link setting or after removing its recipient | Details/action are denied. Re-enabling the setting must not revive a revoked link. Cancelled bookings cannot be checked in. |
| Double-click email check-in, retry a lost response, or use the staff page after email check-in | One stay transition and one admin event are recorded. Refreshing shows the saved state. Email delivery retries remain subject to SMTP's at-least-once delivery behavior. |
| Inspect finance after WhatsApp confirmation | There should be no gateway payment, payable settlement or gateway refund for the booking. Check the audit log for the confirming admin. |
| Remove production mail settings, use an invalid WhatsApp number, or enable live gateway mode with WhatsApp mode | Launch preflight fails. Complete production settings and repeat the check before staging acceptance. |

### Retest before go-live

With the production sender configured on the staging host, confirm one WhatsApp reservation for a test recipient the team controls. Verify that the confirmation reaches the inbox, then recover the booking in a fresh browser using the same reference and the code delivered to the booking email. Check the destination on the prefilled WhatsApp message and the booking team's ability to find it by reference. Record the booking reference and the notification status. Local mail tests exercise the outbox and recovery logic. This staging test verifies the actual sender, network and delivery.

## Deployment

For a Linux host with Docker Compose, use `compose.production.yaml`. It builds the API and website from the same checkout, runs the configuration check and migrations before starting the API, and serves HTTPS and `/api/*` from one hostname. Only the web server publishes ports. Railway deployment needs its own service/network configuration; do not treat the fixed Docker Compose proxy address as Railway's trusted proxy address.

For Railway, follow [the account and deployment walkthrough](deploy/RAILWAY.md). The Railway website uses `deploy/Dockerfile.railway-web` with `deploy/Caddyfile.railway`, the assigned HTTP port, and a permanent HTTPS API base supplied at build time. The API continues to use `api/Dockerfile`. This configuration is prepared locally; no Railway project or deployment has been created by it.

1. Provision a private PostgreSQL database reachable from the API containers. Use its private hostname or address in `DATABASE_URL`. Copy the blank [production settings template](deploy/production.env.example) to a private file outside the checkout and restrict access to it. Set `DATABASE_URL`, `BOOKING_ACCESS_SECRET`, the verified `WHATSAPP_RESERVATION_NUMBER` in international format, the private [R2 image settings](api/R2_STORAGE.md), and the SMTP, sender, outbox key and worker settings from [Booking emails](api/BOOKING_EMAILS.md). Keep these values out of the frontend build. The Compose file supplies the WhatsApp mode, disables live card checkout and retains the legacy image volume for filesystem compatibility.
2. Point the hostname to the host and allow inbound TCP 80 and 443 for HTTPS. Check that Docker subnet `172.30.42.0/24` does not overlap the host or database network. If you change it, update the web server address and the API's trusted proxy address together. Use a separate hostname and database for staging. To run both stacks on one host, use separate Compose project names and override staging's published ports and Docker subnet.
3. Take a database restore point and preserve the `hotel_images` volume before upgrades. For a fresh deployment, import the approved catalogue, images and inventory. Create the first admin through the private bootstrap command described in [API operations](api/OPERATIONS.md).
4. Run the release commands from the checkout root on the target host.

```sh
export RAHA_DOMAIN=booking.example.com
export RAHA_API_ENV_FILE=/etc/raha/production.env
export RAHA_RELEASE_TAG="$(git rev-parse --short HEAD)"
docker compose -f compose.production.yaml up -d --build --wait
curl --fail "https://${RAHA_DOMAIN}/api/health"
curl --fail "https://${RAHA_DOMAIN}/api/v1/checkout/config"
```

The checks should return `{"ok":true}` and `{"mode":"whatsapp"}`. Keep the database and image backups together and preserve Caddy's `caddy_data` volume across releases. For separate hosting, use `api/Dockerfile`, apply all pending migrations through `027_r2_image_storage.sql` as a release job, and build the frontend with the HTTPS API URL and reservations enabled. Set `PUBLIC_SITE_URL` to the permanent website origin so new staff check-in emails use that address. Launch preflight rejects temporary tunnels and origins that do not match the approved frontend.

Before routing public traffic, complete the staging guest-to-admin-to-customer test, including an authorized SMTP delivery and booking recovery. Use the approved booking, cancellation, privacy and pricing copy for off-site payments. See [Saudi launch review](SAUDI_LAUNCH_REVIEW.md).

## Example confirmation email

The temporary local WhatsApp pilot can explicitly enable `DEV_WHATSAPP_PILOT_PASSWORD_LOGIN=true` for phone-free team testing. It requires the loopback-only `raha_whatsapp_pilot` database, development mode, disabled gateway payments, and a separate private gateway expiring within eight days. The bypass stops when that access window expires. Real SMTP remains enabled for pilot email testing. Keep this flag false or unset for deployment; runtime validation and production preflight reject it in production. Ordinary password verification, user permissions, session expiry, and audit logging still apply.

**Subject** Raha — Booking confirmed / تأكيد الحجز

**Body** Booking confirmed, followed by the guest name, hotel, room, Saudi stay dates, room and guest counts, contact details, booking total in SAR, reference, recovery instructions and support contact. The confirmation template includes Arabic, English and Turkish. Hotel messages use each recipient's selected language.
