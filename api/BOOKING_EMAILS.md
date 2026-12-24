# Hotel booking email delivery

The WhatsApp release and payment checkout both use the booking email worker. The isolated client demo uses Mailpit to capture its messages for review.

## Two independent hotel workflows

- **Staff account:** admin creates a `hotel_staff` account, assigns hotels, and the employee signs in to manage arrivals/departures. This grants no access to another hotel's records.
- **Email only:** Admin → Hotel staff → **Hotel booking emails**, select one hotel, add its authorized recipients (up to ten), choose Arabic/English/Turkish for each, enable delivery, then **Update**. No account, password or portal login is created. Staff accounts are not automatically enrolled as recipients. A hotel can use either workflow or both.

Edits remain a draft until Update; Discard restores saved values. Changing the selected hotel is disabled while there are unsaved changes.

The admin sign-in address is independent of hotel contacts. Admin → Notifications → **My admin email notifications** now offers separate booking-confirmed and guest-checked-in emails for all hotels. Each active admin saves their own switches and language with Update; delivery goes to that admin's account email. Defaults are off. These preferences do not grant staff permissions or create hotel contacts. Removing the preference, disabling an event, deactivating the account or changing its address withdraws affected pending messages. Preferences apply to new events, not historic bookings.

Admin check-in email is created by the same transaction that records arrival, from either the staff portal or the private hotel link. Repeated/concurrent check-in commands reuse the existing status and do not create another event email. Messages include the reference, hotel/room, guest details, booking total, status and event time in Saudi Arabia. They never include the staff's private link or customer recovery tokens. SMTP delivery remains at least once, as described below.

## Arrival-day hotel check-in links

Apply all pending migrations through `026_admin_email_lock_order.sql`. Set server-only `PUBLIC_SITE_URL` to the stable HTTPS website origin (the production Compose configuration derives this from `RAHA_DOMAIN`), then enable **Send a check-in link on arrival day** for the hotel's existing email recipients and press Update. The worker schedules a separate, branded email for **09:00 Saudi time on arrival day**, or immediately if confirmation is later that day. Same-day arrivals still receive no day-before reminder; check-in email is a separate option.

The email button opens `/hotel/check-in` with a private fragment token. No staff login is required. Staff review the guest/stay details and explicitly confirm arrival in the page's dialog. GET/review never changes a stay, so email scanners cannot record arrival. The original staff account workflow continues to work.

Links authorize only one booking at one hotel, for one currently configured contact, from midnight at the start of arrival day until midnight at its end (Asia/Riyadh). Only token hashes are stored in the link table; URLs in the email payload are encrypted at rest. The frontend removes the fragment after loading it and submits the token in a private request header. Do not forward these emails to guests or unauthorized people. Links cannot cancel, refund, edit a booking or access other stays. Requests are rate limited and responses are not cached.

Removing the contact deletes its links; disabling delivery/check-in links permanently revokes existing links. Re-enabling does not revive them. Cancelled stays cannot use a link. Already checked-in stays cannot generate a duplicate action or admin notice. After link expiry, authorized staff can continue using their existing account within the normal stay rules. The activity log records whether check-in came from a staff account or an email contact. New settings do not automatically send historic guest details to new contacts.

The worker and public site must remain online. A temporary tunnel URL must match `PUBLIC_SITE_URL`; already emailed URLs will stop working if that tunnel changes. Use the permanent production domain before launch.

## Branded email layout

Customer and hotel booking notices include an HTML version with Raha's teal/gold wordmark, separate reservation/guest sections, readable dates, full wrapping references and an Arabic right-to-left layout. Plain text remains available. Other transactional messages and older queued payloads receive a safe branded HTML wrapper at send time. No remote images, scripts or access tokens are added.

New website checkouts save the selected Arabic/English/Turkish language for the customer's confirmation. Hotel messages use each recipient's configured language independently. Admin messages use each admin's saved language. Apply migrations before starting the updated API. Older checkouts and integrations that omit the language use English. Already delivered emails cannot change; the template applies to newly generated messages.

## Timing and content

When an admin accepts a WhatsApp reservation, or a verified successful payment creates a confirmed booking, the same database transaction queues:

1. Customer confirmation with the reference, booking date, hotel and room type, stay dates, guest contact details, room/guest counts, and either the booking total for WhatsApp reservations or the amount paid through checkout. The guest can recover access using the reference and booking email.
2. Immediate, separate confirmation for each configured recipient belonging to **that booking's hotel**.
3. If enabled, one reminder per recipient at **09:00 Asia/Riyadh on the calendar day before arrival** (admin can change the hour for new bookings).

Same-day bookings receive the immediate confirmation only. If a booking is made after its day-before reminder time, it also receives immediate confirmation only. Future reminders are persisted in PostgreSQL, so an application restart does not lose their schedule. The worker checks every five seconds; the delivery service must remain running. Reminders expire at the beginning of arrival day rather than sending an outdated “tomorrow” notice after downtime.

Hotel notices include reference, guest name/email/phone, property/room, arrival/departure and room/guest counts. They do not contain customer booking-access tokens, recovery codes, card data, settlement shares or support conversations. They are separate single-recipient emails, not a shared CC list. Confirmation/reminder notices do not grant hotel portal access. The arrival-day message contains the separately scoped private check-in link described above; receiving or opening it does not record check-in.

Approved cancellation queues an update to that hotel's existing booking recipients. Confirmation/reminder eligibility is rechecked before dispatch; cancelled bookings, disabled settings, removed recipients and checked-in stays do not get stale arrival reminders. In-flight SMTP messages already accepted by the provider cannot be recalled. The existing customer cancellation update continues separately; cancellation is not a refund.

Recipient/timing changes apply to **new bookings**: new addresses are not backfilled with historic guest details; changing an hour does not reschedule existing reminders. Disabling delivery/reminders or removing an address withdraws affected queued emails. Re-enabling does not resurrect messages previously withdrawn. Delivery is at least once: a crash after SMTP acceptance and before recording success may cause a duplicate; stable message IDs, transaction leases and unique event keys reduce this risk.

## Company Gmail setup

Requested sender: **rahlaalraha@gmail.com**. Use the exact spelling; it differs from some legacy marketing contact addresses.

The current backend uses Nodemailer SMTP. Google supports app passwords when two-step verification is enabled and the account permits them. The account owner creates one specifically for the server and stores it directly in the deployment's private secret settings. Do not paste the normal Gmail password or app password into chat, commit it, or put it in frontend settings.

Server-only settings (values below are configuration guidance, not active credentials):

```dotenv
SMTP_HOST=smtp.gmail.com
SMTP_PORT=465
SMTP_USER=rahlaalraha@gmail.com
SMTP_PASSWORD=<server-specific Google app password>
EMAIL_FROM=rahlaalraha@gmail.com
EMAIL_OUTBOX_KEY=<64 hexadecimal characters generated privately>
EMAIL_WORKER_ENABLED=true
SMTP_INSECURE_LOCAL=false
```

Keep an existing outbox encryption key when changing SMTP provider: pending messages require the same key. If an account cannot create app passwords, use a supported transactional SMTP provider; Google OAuth would require additional implementation and is not configured by this change.

Personal Gmail has sending limits and can temporarily block delivery. Google documents possible blocking above 500 outgoing messages/day. With two hotel contacts, one booking can generate **five emails** (customer + two confirmations + two reminders), before login/support/cancellation emails. Gmail is therefore suitable only where the expected volume and operational requirements fit its limits; use a transactional provider for higher volume and delivery monitoring. SMTP acceptance does not establish inbox placement or human acknowledgement. Failed messages appear in Admin → Notifications and can be retried when still eligible.

Before launch, confirm a synthetic reservation on staging and check delivery to both the pilot guest and the booked hotel's inbox. Compare the reference and stay details with the staff portal, then test a same-day check-in. Also check Saudi reminder timing, failed-delivery retry, recipient revocation and cancellation. The demo keeps SMTP pointed at Mailpit even if real-looking recipient addresses are entered.

Sources checked 1 November 2026: [Google app passwords](https://support.google.com/accounts/answer/185833), [Google sending limits](https://support.google.com/mail/answer/22839), [Nodemailer Gmail guidance](https://nodemailer.com/guides/using-gmail).
