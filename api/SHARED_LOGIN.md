# Shared login contract (local review)

Apply migration `008_shared_login.sql` before starting the updated API. Review
verification applied it only to the isolated review/test databases, not the
normal booking database. Do not publish these changes without review.

- `POST /v1/access/login`: `{email, password}`. No role accepted. The server
  either returns a customer session or `{verificationRequired:true,
  challengeToken}`. Unknown, inactive and ambiguous identities fail closed.
  Password sign-in throttles allow ten attempts per normalized email and twenty
  per network in a fixed window: five minutes for stored admin/staff identities,
  fifteen minutes for customers/unknown emails. The server selects the window;
  the request cannot provide a role or override it. `Retry-After` is returned on
  rejection. Authenticator network attempts also use a five-minute window.
- `POST /v1/access/verify`: `{challengeToken, code}` with a six-digit
  authenticator code. Single-use, five-minute challenges allow five incorrect
  attempts; attempts commit even on rejection. Password/TOTP resets invalidate
  outstanding challenges. Network and per-email throttles apply.
- `POST /v1/access/register`: `{email, password, fullName?, phone?}` (16–200 characters). The customer UI requires a name and phone; legacy clients may omit them. A generic
  `202` response returns an email challenge ID. It never provisions staff/admin.
  Privileged email addresses are reserved; existing passwords are not overwritten.
- `POST /v1/customer-access/verify`: `{challengeId, code}` completes registration
  after an eight-digit, single-use email code. Only salted scrypt hashes are stored.
  No password, role, authenticator secret or code is returned from registration.

Existing passwordless customer accounts can use verified registration once to
set their first password. Existing passwords cannot be reset through registration.
Customer password recovery is available at `/forgot-password`: request an
eight-digit email code through `POST /v1/access/password-reset`, then submit
`{challengeId,code,password}` to `/v1/access/password-reset/verify`. Generic request
responses conceal account existence; only active customer accounts with a
password are eligible. Codes expire in 15 minutes, lock after five failures, are
single-use and become invalid after any password change. Recovery never resets
admin/staff credentials and does not automatically sign in. All existing
customer sessions and pending registration/access codes are revoked on success.
Authenticated customers may use `POST /v1/customer/password` with their current
password and a new password. Admin/staff credential recovery remains operator
controlled. Legacy email-access endpoints
are retained for compatibility, but the shared frontend login uses passwords.
This is not a claim that hiding role names provides authorization: protected API
routes still check server-side role, hotel assignment and booking ownership.

`src/shared-login.integration.test.ts` verifies customer registration, hashed
passwords, cross-role denial, privileged email protection, consumed/expired
challenges, five-attempt lockout and credential-reset invalidation. It refuses
production/non-test databases. Run it only against an isolated migrated test DB:

```powershell
bun x tsx --test src/shared-login.integration.test.ts
```

Live payments remain disabled. Email-provider delivery and genuine Moyasar
sandbox callbacks/webhooks remain separate launch gates.

Admin contact/search and notification context require migrations
`009_staff_contact.sql` and `010_notification_context.sql`. Staff list/create/edit
accept `fullName` and `phone`; list endpoints accept a bounded `search` query
before pagination. Migration `011_customer_profile_security.sql` adds customer
profile fields and reset challenges. Customers can read/edit their own name and
phone through `/v1/customer/me`; email and role cannot be changed there.
Admin contacts prefer the customer profile and use linked booking ownership only
as an explicitly labeled legacy fallback, never matching a guest email alone.
Notifications return safe relational
booking/support metadata and `canRetry`, excluding encrypted bodies and codes.
See `../ADMIN_REVIEW.md` for operator explanations and the review checklist.
