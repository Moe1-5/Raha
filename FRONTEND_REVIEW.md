# Reservation frontend — local review

This branch is local. Do not push or publish until the owner approves the screens
and live-payment/email verification has been completed separately.

## Screens

- `/` — existing multilingual marketing page, unchanged images and contact number.
  The header no longer shows a phone number. Cairo is used for Arabic.
- `/book` — hotel cards with property-specific details links. Main landing-page
  booking CTAs now lead here, not to WhatsApp. WhatsApp remains for support/contact.
- `/hotels/:slug` — property photographs, descriptions, amenities, room types,
  dates and live availability. Hotels without verified online inventory remain
  viewable but cannot accept online reservations or display invented rates.
- `/checkout` — rechecks availability, guest details, optional signed-in checkout,
  explicit full-payment/support policy, expiring checkout, no-charge local demo,
  Moyasar form, verified callback and polling, confirmed/manual-review/expiry states.
  Old `/book?checkout=...` callback links still recover checkout.
- `/account` — optional email/password customer access, paginated own bookings,
  guest booking lookup/recovery, secure guest claim, and admin support conversations.
- `/login` and `/register` — the same shared access component for every role.
  No role selector. Everyone enters email/password. Admin/staff then complete an
  authenticator challenge; passwords alone never create a privileged session.
  Customer registration verifies email before saving the salted password hash.
  The server's authenticated role selects `/account`, `/admin`, or `/staff`.
  Only customer registration is public; privileged accounts remain operator-provisioned.
- `/admin` — password/TOTP login, reporting, hotel/room editing and drafts,
  atomic inventory/rate ranges, paginated booking details, support, staff assignments
  and credential resets, customer activation, payment exceptions, manual ledger,
  email status/retry, audit and password maintenance.
- `/staff` — password/TOTP login, assigned hotel arrivals/departures, stay actions,
  total offline room blocks, rate-free calendar and password maintenance.

## Start locally (PowerShell, Bun)

The recommended full-stack review now uses Docker Compose from the repository
root: `docker compose up --watch`. It starts the database, migrations, API and
frontend, reuses existing review data, and serves http://127.0.0.1:4177/book.
See [LOCAL_DOCKER.md](LOCAL_DOCKER.md) for the one-command workflow and demo access.
The manual process below is still available as an alternative.

Keep Docker Desktop open. Start the configured local backend in one terminal:

```powershell
cd C:\Users\albad\Desktop\company-project\Raha\api
bun run migrate
bun run dev
```

In another terminal:

```powershell
cd C:\Users\albad\Desktop\company-project\Raha
bun run dev -- --host 127.0.0.1 --port 4175 --strictPort
```

Open `http://127.0.0.1:4175/book`, `/account`, `/admin` or `/staff`.
By default, Vite proxies `/backend` to the local API on port 4100. The proxy is
development-only; configure the public HTTPS API URL and exact allowed browser
origin separately before deployment. Existing `VITE_API_BASE_URL` overrides apply.
Only public configuration can go in `VITE_*`; never put private backend keys there.

An empty hotel catalog is an intentional safe state. Real hotels cannot be booked
until the admin sets and verifies room types, rates, allotments and activation.
For synthetic review records, use only the backend's separate disposable
`raha_review` database; do not seed fake data into the normal database.

## Source map

`src/portal/shared/`: form controls, panels, language support, async loading/action
hooks and browser-tab session handling.

`src/portal/customer/`: account access, booking recovery, conversations and payment.
It now includes `HotelsPage`, `hotel-content`, `HotelGallery` and `stay-selection`.
`src/portal/BookingPage.tsx`: selected-hotel room/dates and the separate checkout flow.

`src/portal/operations/`: separate catalog, inventory, bookings/reporting, people,
support, ledger and audit/notification screens. `OperationsPage.tsx` owns login,
role validation and responsive portal navigation.

Screens use existing design tokens: porcelain/paper, fawn gold, coffee text, teal
and green actions. Mobile layouts stack; Arabic is RTL. Icons are Lucide with
the existing WhatsApp brand icon. No invented hotel photos/rates are shown.

## Important behavior

- Card details are handled by Moyasar's hosted form, not React state.
- Only verified backend results confirm a booking. Manual review is not success.
- Hold and checkout retries reuse separate idempotency keys for identical inputs
  within a booking attempt. Changed inputs start a new attempt.
- Credentials remain in browser-tab session storage, not URLs or local storage.
- A new authenticated role removes other role sessions from this browser tab,
  without deleting private guest booking credentials. Backend authorization is
  still checked on every protected request; browser routing does not grant a role.
- Requests are bounded, duplicate action taps are locked, and collection screens
  use server pagination. Reads discard stale responses after navigation.
- No customer self-service cancellation. Support requests go to the admin inbox.
- Resolving exceptions and editing the ledger never refund or transfer money.
- Staff pages do not fetch admin rates or payment data.
- Private pages set `noindex,nofollow`; this is not access control. Backend role
  and ownership checks remain authoritative.

## Before production

Complete real Moyasar sandbox redirects/webhooks (including lost connection,
late payment and manual review), SMTP code delivery, hold expiry, session expiry,
cross-role denial, accessible mobile/RTL review, and hotel business approval.
Third-party fonts and payment-form assets need internet access. No live payment
or email credentials have been added by this frontend work.

## Customer increment verification — 2026-10-04

The current browser review uses a separate `raha_review` database, with
**LOCAL DEMO — NOT REAL** hotels and `example.invalid` guests. It never charges
money or writes to the normal reservation database.

- Live hotel/room selection, guest-capacity rejection, unavailable room quantities,
  and a server-supplied SAR 300 quote were verified through the UI.
- A guest supplied details and accepted full-payment/support wording, completed
  no-charge checkout, received a confirmed booking, reloaded the confirmation,
  and opened private guest booking details without creating an account.
- A guest support message appeared in the existing admin inbox. An admin reply
  appeared in the guest conversation. No cancellation/refund was performed.
- A pending checkout survives reload as a verification screen, not another payment
  form. A return URL in a different tab without its credential also blocks payment.
- Expiry and manual-review display states were simulated only on a named synthetic
  pending checkout. Server-reported expiry now hides cached payment controls;
  manual review retains its reference and never displays booking confirmation.
  These simulations are UI evidence, not proof of real late-payment reconciliation.
- Customer registration was verified using actual API requests, the email worker,
  and a loopback-only SMTP capture inbox. No mail was relayed externally.
- Staff signing in through an admin-entry link landed at `/staff`; admin signing
  in through a staff-entry link landed at `/admin`. Customer registration through
  a staff return link landed at `/account`. Dashboard feature modules were unchanged.
- Arabic RTL/Cairo 800 and English/Turkish layouts were checked at 320/375px,
  with desktop review as well. Mobile controls use 16px input text.
- Frontend safety/routing/session tests, frontend build, backend typecheck,
  and the 14 backend unit/route-regression tests are the automated review gates.

The temporary demo frontend is on port 4176, connected only to the review API
on 4101. The normal development setup uses frontend 4175 and API 4100;
those normal services are not started by this review fixture.
`RAHA_DEV_API_TARGET` can override the local Vite proxy target for isolated
testing; it is not a public Vercel variable.

This is not live-payment certification. Real Moyasar redirects/webhooks, SMTP
delivery, final cancellation wording, and business-approved inventory/rates
remain production release checks. The code has not been pushed or deployed.

## Real provider checks requiring credentials

- Moyasar test publishable/secret keys and a test webhook secret: verify approved
  test-card success/failure, 3DS return, interrupted redirects, duplicate callbacks,
  webhook delivery before/after the browser return, and late-payment/manual-review
  behavior against the real sandbox. A stored payment ID is not proof of payment.
- Approved SMTP provider credentials and sender/domain verification: confirm
  delivery of registration/login/recovery codes, booking confirmations and replies
  to real inboxes. The local SMTP capture does not verify production delivery.
- Keep live payment disabled until merchant/business approval, inventory/rates,
  support policy, settlement operations, HTTPS origins and release review are ready.

The client callback configuration was checked against
[Moyasar's form configuration](https://docs.moyasar.com/guides/references/form-configuration)
and [backend verification guidance](https://docs.moyasar.com/getting-started/your-first-payment).
No private payment key is included in frontend code.

## Hotel-first / neutral login revision — 2026-10-04

- Landing hero, offer, hotel cards, property photo sections and Madinah hotel
  booking links point into `/book` or `/hotels/:slug`. Contact/transport WhatsApp
  links remain contact actions. The old marketing request form is no longer shown.
- One email/password form has no role tabs or role query parameter. Registration
  creates only verified customer accounts. Existing passwordless customers can
  use verified registration once to set their first password. Password recovery
  for existing password accounts is not included in this review increment.
- Prices are not carried from client storage into payment. Checkout reads only
  validated stay identifiers/dates/counts and requests a fresh server quote.
- A synthetic review customer signed in, returned to `/checkout`, completed a
  no-charge booking and saw the confirmed reference in their own booking list.
- 22 frontend tests (69 assertions), frontend build, backend typecheck and 14
  backend unit/route tests passed. New shared-login integration checks passed in
  a separately created disposable database, without touching normal booking data.
- Migration 008 was applied only to local review/test databases. Apply it to any
  other chosen local environment before using shared password login there.

This is local review work, not approval to publish or enable live charging.

## Completion audit of this customer increment — 2026-10-04

| Requirement | Verified evidence |
| --- | --- |
| Landing page leads to reservations | Main booking CTAs link to `/book`; property cards link to their own `/hotels/:slug`. The mobile hero CTA was followed into the catalog. WhatsApp remains a contact/support alternative. |
| Hotel-first details and room/date selection | Property photographs loaded and gallery navigation changed the displayed photo. The synthetic hotel's date changes cleared the previous quote; the new server quote was SAR 280 for 12–13 October. Existing capacity and malformed-date regression checks pass. |
| Guest details and full-payment/support policy | A new anonymous guest filled name/email/phone, accepted the full-payment and no-self-service-cancellation notice, and proceeded to checkout without an account. |
| Verified confirmation and private guest details | No-charge confirmation produced synthetic booking `e1247f13-c124-42bd-826d-dac6cb5c778d`; reloading kept confirmation. The private details displayed the correct stay and support UI. A fresh tab with only that reference did not reveal details and requested email recovery instead. |
| Safe reload and payment-return states | Pending checkout `4bc3e666-ea52-4446-9300-833c3a04c96a` reloaded into verification, with no second payment form. Opening its return URL in another tab without a credential explicitly blocked payment. |
| Expiry and manual review | Only named synthetic pending records were changed in `raha_review`. Server expiry hid payment controls and offered status/support before another search. Manual-review checkout `0064d77c-e59b-4a5d-b526-b35a53d146d5` showed its reference and explicitly said it was not a confirmed stay. No money was processed. |
| Admin-directed support | The prior synthetic confirmed booking and its customer message remain in the review database. The earlier browser round trip verified its admin reply. The existing conversation component uses the protected booking-support API and offers no automatic cancellation or refund. |
| Theme, mobile, Arabic and translations | Current property details and room controls were checked at an actual 320px viewport in Arabic, English and Turkish, and at 375px in Arabic. Content stayed within the viewport; inputs are 16px. Arabic headings/actions use Cairo 800 and RTL. Desktop guest details were also reviewed. |
| Shared access, existing role scaffolding | Neutral email/password login, customer-only verified registration, privileged authenticator challenges and role-directed destinations passed the separate database integration check. Existing admin/staff modules are retained; no new portal expansion is part of this increment. |
| Automated gates | 22 frontend tests / 69 assertions, frontend TypeScript + Vite build, backend typecheck and 14 configured backend unit/route regression tests passed. The countdown now fails closed on malformed deadlines, with a new regression test. |
| Local isolation and release gates | The review API uses only `raha_review` on 4101, and the UI uses 4176. No live payment keys were used, no real card was charged, and no mail was relayed externally. Real Moyasar and SMTP checks are listed above as release gates. Git HEAD remains `c220a49`; this work is uncommitted and was not pushed or deployed. |

The customer increment is ready for owner review. This does **not** certify live
payments, authorize publishing, or imply that real hotel inventory/rates are ready.
Review this increment before expanding other frontend components.

## Customer review refinements — 2026-10-04

- Keep the approved experimental reservation form and guest → checkout → confirmation flow.
  Real properties now also show the date/guest form while admin room types are
  pending; unavailable choices and checkout remain disabled. No invented hotel prices.
- `/book` separates Makkah and Madinah with localized city headings, gold lines,
  dots and a destination icon. Hotel cards keep their own details links.
- The account/person icon lives beside the brand in the top bar, not in the
  reservation hero. Landing menus lead to the catalog, bookings/support and
  neutral login; only About and Contact remain landing-section shortcuts.
- Landing and customer headers are sticky. The landing wrapper uses horizontal
  clipping rather than a scrolling overflow container so sticky positioning works.
- “All hotels” is an outlined back button with a direction-aware arrow to `/book`.
- Each marketed property has 4–6 photographs. 25 additional images (about 2.4 MB
  total) were selected from the supplied public Drive folders and compressed as
  WebP without cropping away room details. Source collages remain intact.
  These show the property, not guaranteed bookable room categories or capacities.
- Galleries advance every six seconds when visible and idle, and support manual
  arrows, thumbnails, swipe and pause. Automatic movement stops for reduced-motion
  preferences, background tabs, off-screen galleries and focused/hovered controls.
- Confirmed guest bookings offer an optional account invitation. Dismissing it
  keeps the guest confirmation and does not reopen it on reload in that tab.
  The invitation's login/registration return can link that stay using the existing
  protected claim endpoint: verified customer session + private booking token +
  server-checked matching email. The reference in a URL alone never grants access.
- Frontend build and 27 tests / 155 assertions passed after the refinements.
  Further browser review evidence is recorded below; no live payments or deployment.

Media provenance: see `HOTEL_MEDIA_SOURCES.md`. All changes remain local for review.

### Browser checks for the refinements

- Makkah and Madinah catalog sections fit an actual 320 px viewport in Arabic,
  English and Turkish, including the decorative divider; no page horizontal overflow.
- At 375 px, additional Verta photographs loaded; automatic advancement, manual
  next, pause and thumbnails worked. The entire photograph remains visible.
- Real Verta details display the retained date/guest form and explicitly wait for
  admin-configured room types; no made-up payable quote is offered.
- Landing navigation reached `/book`. After navigating to About and scrolling
  approximately 8300 px, the sticky header's top position stayed at 0.
- A synthetic no-charge stay for 16–17 October confirmed as
  `f672106a-49e6-489c-bfcb-6825900536dd`, then displayed the optional account dialog.
  Dismissal + reload kept confirmation without forcing registration or reopening.
- The invitation return through the existing synthetic customer's shared login
  securely linked that guest stay, showed the success message, and included the
  stay in the customer's booking list. No card data, live charge or external email.

Account invitation and catalog screenshots are saved in the local review artifacts.
