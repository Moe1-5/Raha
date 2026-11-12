# Hotel booking email delivery

Implemented on the feature branch, 1 November 2026. Real Gmail delivery has not been configured or tested. The isolated client demo uses Mailpit and never forwards its captured messages externally.

## Two independent hotel workflows

- **Staff account:** admin creates a `hotel_staff` account, assigns hotels, and the employee signs in to manage arrivals/departures. This grants no access to another hotel's records.
- **Email only:** Admin → Hotel staff → **Hotel booking emails**, select one hotel, add its authorized recipients (up to ten), choose Arabic/English/Turkish for each, enable delivery, then **Update**. No account, password or portal login is created. Staff accounts are not automatically enrolled as recipients. A hotel can use either workflow or both.

Edits remain a draft until Update; Discard restores saved values. Changing the selected hotel is disabled while there are unsaved changes.

## Timing and content

After a verified successful payment creates a confirmed booking, the same database transaction queues:

1. Customer confirmation: reference, booking date, hotel and room type, stay dates, guest contact details, room/guest counts and amount paid. Existing private booking recovery remains unchanged.
2. Immediate, separate confirmation for each configured recipient belonging to **that booking's hotel**.
3. If enabled, one reminder per recipient at **09:00 Asia/Riyadh on the calendar day before arrival** (admin can change the hour for new bookings).

Same-day bookings receive the immediate confirmation only. If a booking is made after its day-before reminder time, it also receives immediate confirmation only. Future reminders are persisted in PostgreSQL, so an application restart does not lose their schedule. The worker checks every five seconds; the delivery service must remain running. Reminders expire at the beginning of arrival day rather than sending an outdated “tomorrow” notice after downtime.

Hotel notices include reference, guest name/email/phone, property/room, arrival/departure and room/guest counts. They do not contain private booking tokens, recovery codes, card data, settlement shares or support conversations. They are separate single-recipient emails, not a shared CC list. These transactional emails do not record check-in or grant a hotel access token.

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

Before real launch, test an authorized real booking in the payment sandbox, delivery to both customer and hotel, Saudi reminder timing, failed-delivery retry, recipient revocation and cancellation. The demo keeps SMTP pointed at Mailpit even if real-looking recipient addresses are entered.

Sources checked 1 November 2026: [Google app passwords](https://support.google.com/accounts/answer/185833), [Google sending limits](https://support.google.com/mail/answer/22839), [Nodemailer Gmail guidance](https://nodemailer.com/guides/using-gmail).
