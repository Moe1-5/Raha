# Backend operations and launch checklist

See [hotel booking email setup](BOOKING_EMAILS.md) for independent email-only hotel contacts, arrival reminder timing and the company Gmail configuration. See [the Saudi launch review](../SAUDI_LAUNCH_REVIEW.md) for policy, tax, licensing and payment-provider onboarding gaps checked on 1 November 2026. Neither document establishes regulatory or merchant approval.

See [the October 18 readiness audit](../PRODUCTION_READINESS.md) for current
feature verification and launch blockers. This checklist is not a deployment
approval. Database **and uploaded image files** require persistent storage,
coordinated backups and a tested restore. The new read-only preflight is
`node dist/cli/production-readiness.js`; it cannot verify external operations.

Local implementation and container/database checks passed on 2026-10-03. No backend deployment or real charging has occurred. Code-work approval is not approval to enable live payments.

## External prerequisites

1. Complete Raha merchant approval and hotel inventory/settlement agreements. Obtain full Moyasar sandbox keys (not only a secret-key ID) and a webhook secret. Store them privately; never Git or browser variables.
2. Choose a transactional email provider, approve its sender/domain DNS, configure SMTP and a stable random `EMAIL_OUTBOX_KEY`, and run the worker/scheduler. Account/recovery codes require delivery. Drain pending mail before changing its encryption key.
3. Provision separate UTF-8 development/staging/production PostgreSQL databases with encrypted storage/backups, TLS where required, restricted roles and connection capacity. Never run tests/demo seeds against production.
4. Finish frontend review, actual hotel rates/allotments and legal/privacy/tax/Support wording approvals.

## Real sandbox acceptance tests

- Mada/card success, 3-D Secure success/failure/abandonment, browser disconnection with valid webhook, duplicate callback/webhook.
- Exact amount/currency/metadata, wrong keys/mode/secret, provider outage and paid callbacks after expiry/contended inventory.
- Card data goes directly to Moyasar, never API/logs/analytics. Emails contain references, not bearer tokens.
- Paid exceptions require an admin resolution reconciled with the merchant dashboard. No automatic refunds/cancellations/payouts.

Simulated transport tests cannot prove merchant permissions, network/card acceptance, actual webhook delivery or 3-D Secure configuration. Real email delivery/domain authentication must also be tested.

## Deployment after separate approval

1. Pin the reviewed API image/commit. Host the API separately from Vercel's frontend with HTTPS and private configuration. Set exact frontend `ALLOWED_ORIGINS` and known proxy IP/CIDRs; never trust arbitrary forwarding headers.
2. Keep live booking and mocks off. Production needs `BOOKING_ACCESS_SECRET` even while charging is disabled; partial/mixed Moyasar keys are rejected.
3. Take a restore point before migrations. Run `node dist/cli/migrate.js` as a release job with the same image/database. Jobs are serialized, migrations transactional. Do not run an app whose required migration failed.
4. Check `/health`, private access/origins, sessions and real email delivery. Bootstrap admin privately, save TOTP in an authenticator, remove bootstrap password settings; no shared default accounts.
5. Only after explicit launch approval, configure matching live keys/webhook secret, `MOYASAR_LIVE=true` and `ENABLE_LIVE_BOOKING=true`. Register/test the HTTPS webhook URL.
6. Publish the frontend/API connection only after review and verify a real booking with operations and reconciliation.

## Backups, monitoring and recovery

- Enable automated encrypted backups/point-in-time recovery with business-approved retention/recovery objectives. Regularly restore to a separate database and verify migrations, financial/inventory records and Arabic/Turkish text. Protect secrets/outbox keys separately; the database alone cannot decrypt pending mail.
- A local custom-format backup/restore passed with matching test-record counts. This does **not** mean production backup scheduling or disaster recovery is configured.
- Alert on API/database failures, sustained 5xx/429 responses, exceptions, failed/backlogged mail and inventory conflicts. Use credential-free logs, host-level bot/WAF protection, and a security/load review before public traffic.
- Do not erase paid bookings/settlement/audit history to free rooms or simulate refunds. Admin reconciles provider payments and manual hotel settlement under the approved policy.
- On rollback, disable new checkout if integrity is uncertain, retain handling/review for initiated payments and use a schema-compatible image. Never blindly reverse schema changes or delete paid data; restore only through an approved recovery process.
- Recovery: private operator command for active admin; reauthenticated admin reset for staff; email code for customer; email recovery code for guest booking. Resets revoke sessions; retest after credential rotation.

## Intentionally outside the automated scope

Self-service cancellation, automated refunds, direct hotel payouts, hotel PMS/channel-manager sync, SMS/WhatsApp API notices, certified tax invoicing and automatic repricing are not implemented. Support is admin in-app; marketing WhatsApp links are independent. Hotel prices/allotments and offline blocks remain manual, as approved.
