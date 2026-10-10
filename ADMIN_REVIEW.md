# Admin and staff review guide

Open http://127.0.0.1:4177/admin/ar/ or http://127.0.0.1:4177/admin/en/.
Staff equivalents are `/staff/ar/` and `/staff/en/`. Both use the shared `/login`
page, with the authenticated role determining access. Arabic is the initial
operations language; a saved English preference or explicit `/en/` URL selects
English. The language button updates the URL while retaining the current tab.

For daily startup, run `docker compose up --watch` in
`C:\Users\albad\Desktop\company-project\Raha`. Existing environment files are
loaded automatically. See `LOCAL_DOCKER.md` for the demo account and authenticator
instructions. Current local Docker review disables outgoing email and real money
payments, so queued email may remain pending. Previously sent fixture messages
are records from earlier local testing, not evidence of live delivery.

## Changes from this review

- Support replies expand as the text grows and shrink when cleared.
- Customer and staff search runs across server records before pagination. Search
  by name, phone substring, email, or account ID, then press Search or Enter.
  Clearing the search restores the list. Phone search currently matches the
  stored formatting; it does not normalize country codes/spaces.
- Customer cards show email, active state, latest linked booking's guest name and
  phone, creation date, account ID, linked booking count and latest booking's
  arrival date. These are explicitly labeled booking contacts: an account holder
  can book for somebody else. Names/phones are not yet separate customer profile
  fields. Accounts with no linked booking show “Not provided.” An unclaimed guest
  booking with the same email does not supply account contact details.
- Staff creation collects full name and phone. Existing staff contacts can be
  edited; old accounts start without these fields until entered. Password fields
  in the shared login, creation, reset and account security forms have an eye
  button. Staff assignments and credential reset remain separate controls.
- Disabling either type of account opens a confirmation showing its name/email
  and the effect. Cancel/Escape makes no change. Confirm disables sign-in and
  revokes sessions. Reactivation is available later; paid bookings remain stored.
- Each reservation's details appear directly under its View details button. The
  button changes to Hide details. Opening another booking moves the expanded
  details to that booking.
- Notifications have readable event names and expandable delivery information,
  plus related booking, guest, hotel, dates and support conversation when known.
  Existing booking/support notification context is recovered by migration.
- Audit entries have readable action names and expandable recorded values.
- API errors are translated at the display boundary in Arabic. Known errors get
  specific messages; unfamiliar errors get an Arabic fallback. Language-specific
  URLs make the selection bookmarkable; they do not translate API responses by
  themselves. The API continues to return its existing error contract.
- Admin/staff password sign-in now has a five-minute throttle window. Customers
  and unknown emails retain fifteen minutes. Account and network limits both
  apply; the server chooses the policy. The login form counts down Retry-After
  and disables submission until the wait ends.

## What the audit trail is for

It answers “Who changed this, when, and which record did they change?” For
example, an inventory entry identifies the admin, date, room type, total room
allotment and nightly price recorded by that change. Other events cover hotel
edits, staff assignments, account deactivation, support replies, guest arrival
and departure, booking linking, credentials and settlements.

Use it to investigate mistakes, disputed changes or unexpected account actions.
Some events come from a customer or automated process and have no staff email.
It is read-only operational history. It does not undo changes or guarantee a
complete before/after snapshot for every action. Passwords, authenticator secrets,
private access tokens and email bodies are not displayed. Notes entered by an
operator may be retained in audited actions; do not enter credentials in notes.

## What notifications are for

This tab monitors outgoing automated email, including booking confirmations,
support reply notices, account verification and booking recovery. It is useful
when a customer says they did not receive a message. The actual support reply is
in Customer support; this record describes delivery of its email notice.

| State | Meaning |
| --- | --- |
| Pending | Queued for a future attempt, or waiting for email delivery to be enabled. |
| Sending | A worker has claimed the message for an attempt. |
| Sent | The mail service accepted it; this does not prove inbox delivery or reading. |
| Failed | Expired, disabled account, exhausted retries or another delivery failure. |

Open details to see its recipient, related reservation where applicable, attempt
count, schedule, expiry, acceptance time and last failure. Email bodies and login
codes are deliberately excluded. A failed message can be requeued only while its
content remains stored and it is unexpired. Sent/expired messages cannot be
requeued from this control. The worker normally attempts delivery up to six times
with increasing delays before permanent failure.

## Payments and the settlement ledger

Customer booking payments are received by Raha's configured payment provider
account. The hotel still needs to receive its agreed share. This tab tracks
payment problems and the manual record of that hotel share.

Payment exceptions arise when a verified payment cannot be applied normally:
the amount or currency differs, another payment was already applied, or the
temporary room hold expired. A captured payment can need manual review even
though no booking was confirmed. An admin should inspect the payment reference
and provider result, agree the outcome, carry out any required external refund
or follow-up, then record a meaningful resolution note. “Record resolution”
updates the exception record; it does not refund, transfer money or create a
replacement booking.

The settlement ledger creates a record for each confirmed paid booking:

| Ledger state | Operator meaning |
| --- | --- |
| Pending | Booking gross is recorded; the hotel's share has not been assigned. |
| Recorded | Admin entered the agreed hotel share and a note; external payment may still be due. |
| Settled | Admin recorded a hotel payment completed outside this application. |

Example: a guest pays SAR 1,000, and the hotel's agreed share is SAR 800. Record
800 as the hotel share. After paying the hotel through the actual agreed banking
process, record the external transfer reference and mark Settled. The remaining
SAR 200 is the difference before payment fees, taxes and other costs; this ledger
does not calculate net profit. Never mark Settled merely because the customer
paid Raha. This control records a payout; it does not execute one.

The share must be between zero and the booking gross. Final Settled entries are
locked against further editing. Corrections to a finalized settlement currently
need an operator process; there is no reversal/adjustment UI. The overview report
uses booking creation dates in Saudi time, not stay dates or bank payout dates.

## Total nightly allotment

This is the total number of rooms of the selected room type allocated to Raha
for each night. It is entered before subtracting occupied and unavailable rooms.
It may be smaller than the hotel's entire physical inventory.

Example: 10 allocated double rooms − 3 booked − 2 blocked by hotel staff − 1
active temporary hold = 4 available double rooms that night. Do not enter 4 as
the total; enter 10. Availability is calculated from that total. If the selected
range contains seven nights, the entry applies to each of those seven nights,
not seven rooms divided over the range. The price is per room per night in SAR.

The inventory editor's end date is inclusive. Reservation checkout is exclusive:
a stay from October 10 to October 12 occupies the nights of October 10 and 11.
Inventory updates cannot reduce total rooms below existing booked, held and
blocked rooms. A conflicting range update fails as a whole. Rates on existing
bookings remain their original snapshots after a later nightly rate change.

## Password length and hotel URL slug

The 16-character minimum is this project's chosen password policy. A memorable
multiword passphrase can meet it without looking like a random code. Length helps
resist guessing; admin/staff authenticator verification provides another layer.
The review added visibility controls and retained the existing length rule.
Maximum length is 200 characters. Creating/resetting staff shows an authenticator
secret once, to be securely given to that staff member and then dismissed.

A slug is the readable hotel identifier in its web address. For example,
`verta-mahbas` produces `/hotels/verta-mahbas`. Use a unique, lowercase English
identifier with numbers/hyphens and no spaces. It is not a password and customers
do not need to type it to book. Explain it as “the hotel's short website link.”
Changing it changes the link; automatic redirects from old slugs are not provided.

## Other functionality to review

- Shared login: customer password login, customer-only verified registration,
  role-based routing, authenticator entry, wrong/expired/reused code and logout.
  Admin/staff login challenges last five minutes and permit five incorrect codes.
  Sessions last eight hours. The five-minute login throttle did not shorten
  registration/recovery/credential-change protections.
- Account security: password changes require current password + authenticator,
  revoke all sessions and require sign-in again. Staff reset requires admin
  reauthentication and a reason; optionally replaces the authenticator secret.
  Dedicated customer forgot-password UX is still absent; booking recovery is a
  separate feature. Admin/operator recovery is a command, not a public form.
- Staff permissions: only assigned hotels; room blocking and arrivals/departures.
  Staff cannot use admin customer, finance, notification or audit endpoints.
  Check assignment changes and reactivation as well as deactivation.
- Catalog: new hotel drafts begin inactive. Review hotel activation, room type
  activation, city, all localized names, slug uniqueness and capacity (1–20).
  A hotel needs active rooms and dated inventory before availability appears.
- Inventory: save a range, explicit zero rooms, different nightly rates, room
  blocking, past-date rejection, conflicting room totals and clearing successful
  forms. Range entry permits 1–90 days.
- Reservations: date/status filters, multiple pages, detail toggle, nightly price
  snapshots, payment references and linked accounts. On staff pages review
  check-in, checkout and no-show rules: arrivals occur during the stay window;
  no-show is available after the arrival day; checkout requires a checked-in stay.
- Guest booking: temporary room hold/countdown, guest checkout, expiry, successful
  confirmation/reference, account-link invitation and retrieving a guest booking
  on another device. Paid booking changes/cancellations currently use support;
  automatic customer cancellation/refund is not implemented.
- Support: long drafts, send/clear, refresh, open/closed filters, conversation
  closing and rejecting another reply after closure. Sending a reply does not
  itself modify the reservation or payment.
- Finance: unallocated/recorded/settled filters, hotel filter, share bounds, note
  requirement, immutable settled entries and exception resolution. These actions
  can be final records even in review; use synthetic bookings deliberately.
- Notifications/audit: expanded context, delivery state filters, eligible retry,
  expired retry rejection, actor, date and recorded values. Saudi time is used
  for operations. Real provider email/payment delivery still needs separate
  integration verification when those services are configured.
- Presentation: Arabic/English reloads, RTL/LTR, mobile sidebar, keyboard focus,
  dialog Escape/cancel, loading/empty states, search reset and API disconnection.

## Verification

Frontend and backend type checks pass. The existing frontend/backend suites and
the added redirect case pass. Six integration tests pass in a separately created
`raha_admin_review_test_*` database: contact search and permission guards,
notification context/retry eligibility, session revocation, five/fifteen-minute
limits, shared login isolation, account/booking/payment completion and concurrent
migrations. No test fixture was inserted into `raha_review` by these suites.

Browser checks covered Arabic invalid-login feedback, real demo MFA login,
textarea expansion from 128px to 266px for a 12-line draft, customer phone search,
deactivation cancellation, the password eye control, notification context,
language-specific URLs, inline reservation details/collapse and audit details.
The review DB received only additive migrations; existing demo accounts and paid
bookings were retained.
