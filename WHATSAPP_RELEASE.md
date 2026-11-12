# WhatsApp reservations release

Branch `release/whatsapp-reservations` in the separate `whatsapp-release` checkout. Start from a staging API and an empty or sanitized staging PostgreSQL database. Use two hotels, one active room type per hotel, a few future dates priced in SAR, one admin, one customer, and staff assigned to just one hotel. Give one hotel an email recipient. Use a local inbox or authorized test recipients.

## Reservation flow

1. The guest chooses the hotel, dates, rooms and guests, checks availability, enters contact details and saves the quote.
2. The API stores a draft with a reference and the priced stay. Saving the draft releases the temporary hold. The draft can be confirmed through the end of the check-in day in Saudi time.
3. The guest opens WhatsApp and sends the prefilled quote to the configured business number. It contains the reference, stay details and total. Guest contact details and private access tokens are kept in the system.
4. The admin finds the reference under **Reservations → WhatsApp requests**, checks the off-site payment arrangements and confirms. Confirmation rechecks inventory, room eligibility and the quoted discount. A conflicting request stays pending. The quoted room price is preserved, so review the displayed amount before taking payment.
5. The same reference becomes the booking reference. The guest can check status in the checkout tab. A signed-in customer can see a confirmed reservation in **My bookings**. A guest on another device can recover it there using the reference, booking email and emailed code.

The booking record confirms the stay. Payment collection, receipts, refunds and hotel transfers for WhatsApp reservations are handled by the business outside the app. The system creates no gateway payment or payable settlement entry for these bookings.

## Acceptance test guide

Use Arabic, English and Turkish on mobile and desktop for the public booking path. Mark the outcome of each test and keep the test reference or a screenshot of any failure.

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
| Support and cancellations | Open a support conversation as the guest. Reply as admin and view it as the guest. Request cancellation, then test approve and reject separately. Verify cancellation updates inventory and sends eligible notifications. Reconcile any external refund with the operator. |
| Finance, reports and audit | Verify the confirmed stay appears in reservations and reporting, and approval records the admin actor. Verify the quote creates no gateway payment, payment exception, refund balance or payable settlement. Test existing gateway refunds, exceptions and payout controls in the isolated payment demo with mock data. |
| Deployment and recovery | Apply migrations to a disposable copy, run preflight, check HTTPS and API health, test role authorization from the deployed frontend, and exercise email retry. Back up PostgreSQL and images, restore them to staging and verify a saved quote and a confirmed booking. |

## Deployment

- Choose the host and provision a private PostgreSQL database, persistent image storage, production secrets, backups, monitoring and HTTPS. This checkout uses the existing persistent image directory.
- Apply the database migrations through `023_whatsapp_reservations.sql` before running the new API. Build the frontend with `VITE_ENABLE_RESERVATIONS=true` and its production API URL. For a relative `/api` URL, set `RAHA_SAME_ORIGIN_API=true` and configure the host to route that path to the API.
- On the server set `ENABLE_WHATSAPP_RESERVATIONS=true`, `WHATSAPP_RESERVATION_NUMBER=+<country-code-and-number>`, `ENABLE_LIVE_BOOKING=false` and `MOYASAR_LIVE=false`. Use the verified business number the reservation team will monitor. Keep development and finance simulation settings disabled in production.
- Configure SMTP, a private outbox key and the worker using [Booking emails](api/BOOKING_EMAILS.md). The Gmail account used for vendor correspondence is separate from the app's email delivery. Confirm an authorized message reaches an inbox from the production sender before launch. Guest recovery on another device requires working email.
- Set the approved booking, cancellation, privacy and pricing copy for this workflow and make sure staff can reconcile external payments and cancellations. See [Saudi launch review](SAUDI_LAUNCH_REVIEW.md) for the existing policy work.
- Run the server configuration check with `bun run production:check --launch` from `api`. Then complete a staging guest-to-admin-to-customer test before directing public traffic to the release.

## Example confirmation email

**Subject** Raha — Booking confirmed / تأكيد الحجز

**Body** Booking confirmed, followed by the guest name, hotel, room, Saudi stay dates, room and guest counts, contact details, booking total in SAR, reference, recovery instructions and support contact. The confirmation template includes Arabic, English and Turkish. Hotel messages use each recipient's selected language.
