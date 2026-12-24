# Raha on Railway

Setup checked against Railway documentation on 24 December 2026. Deploy the
`release/whatsapp-reservations` branch, which contains the R2/email and Railway
updates. These files do not create or deploy a Railway project. Private environment
files, pilot data and credentials are excluded from Git.

## Account and project

1. Open <https://railway.com/login>. Use GitHub for the account that will own the
   showcase. Google/email login also works, but GitHub must be connected for repo
   deployments. The project can later be transferred to the client.
2. Keep the developer-owned showcase on **Free/Trial**; no paid subscription is
   required for that display-only demo. Credits and service limits apply. The
   existing Nodemailer/Gmail SMTP integration requires Pro or above, so actual
   email delivery is deferred on the free showcase. An HTTPS email API is not
   implemented in this branch. See the free-showcase settings below.
3. Create an **Empty project** called `Raha Showcase`. Add PostgreSQL and two empty
   application services named `raha-api` and `raha-web`. Configure services before
   attaching the repository/triggering builds. Keep API and PostgreSQL in the same
   region. Keep PostgreSQL's public access disabled.

## Free showcase settings

Use the normal production runtime with authentication and role permissions intact;
do not enable development seeding, mock charging or password-only demo shortcuts.
For a display-only showcase, set `EMAIL_WORKER_ENABLED=false`,
`EMAIL_DELIVERY_SCHEDULED=false`, and leave `SMTP_HOST`, `SMTP_USER` and
`SMTP_PASSWORD` empty. Keep fresh private application/outbox keys. No real messages
are sent. Email verification/recovery and delivered confirmation/reminder/check-in
emails cannot be demonstrated with the current SMTP transport on this plan.

Use `node dist/cli/migrate.js` as the free showcase's pre-deploy command. The full
`production-readiness.js --launch` check below correctly reports missing email
delivery and is not a showcase acceptance check. Do not claim a delivery scheduler
exists or invent sender credentials to make it pass. All runtime authentication,
storage, origin, secret and payment-mode safeguards still apply.

The remaining instructions describe full email-enabled hosting. Before real launch
in the client's account, configure actual mail delivery and restore the strict
pre-deploy command below. Free services may sleep or stop when credits run out;
the free link is not a promise of uninterrupted availability.

## First deploy the website shell

Use the repository root for `raha-web` and select branch
`release/whatsapp-reservations`. Set the following variables:

```dotenv
RAILWAY_DOCKERFILE_PATH=deploy/Dockerfile.railway-web
PORT=8080
VITE_ENABLE_RESERVATIONS=false
VITE_API_BASE_URL=
```

Use `/healthz` as its healthcheck. This first build serves the marketing shell
while the API is being configured; it does not enable reservation entry. Railway
terminates HTTPS, while Caddy listens on the container's assigned HTTP port. After
the service starts, generate its public domain in **Settings > Networking** with
target port `8080`. Save this origin for the API settings. Do not point an existing
live client domain at the showcase yet.

## Configure and deploy the API

Set `raha-api`'s root directory to `/api`, connect the same repo and release branch,
and use the Dockerfile already in that directory. Its start command is
`node dist/server.js`, and its healthcheck is `/health`.

Configure the API's private Variables from `production.env.example`, adapting the
following settings. Never copy an entire pilot environment/database into a fresh
deployment, and never put private API settings in `VITE_*` variables. For the free
showcase, apply the mail overrides above to the email-enabled example below.

```dotenv
NODE_ENV=production
HOST=0.0.0.0
PORT=4100
DATABASE_URL=${{Postgres.DATABASE_URL}}
ALLOWED_ORIGINS=https://${{raha-web.RAILWAY_PUBLIC_DOMAIN}}
PUBLIC_SITE_URL=https://${{raha-web.RAILWAY_PUBLIC_DOMAIN}}
TRUSTED_PROXY_ADDRESSES=
IMAGE_STORAGE_PROVIDER=r2
R2_BUCKET=raha-photos-production
R2_IMAGE_PREFIX=raha/showcase/images
ENABLE_WHATSAPP_RESERVATIONS=true
ENABLE_LIVE_BOOKING=false
MOYASAR_LIVE=false
EMAIL_WORKER_ENABLED=true
EMAIL_DELIVERY_SCHEDULED=false
SMTP_INSECURE_LOCAL=false
DEV_BROWSER_MOCK=false
DEV_FINANCE_SIMULATION=false
DEV_LOCAL_MAILPIT=false
DEV_DEMO_SEEDING=false
DEV_DEMO_PASSWORD_LOGIN=false
DEV_WHATSAPP_PILOT_PASSWORD_LOGIN=false
```

`Postgres` must match the actual database service's name. Add the private
`R2_ENDPOINT`, `R2_ACCESS_KEY_ID` and `R2_SECRET_ACCESS_KEY` already verified locally.
Generate fresh production `BOOKING_ACCESS_SECRET` (32+ random characters) and
`EMAIL_OUTBOX_KEY` (64 hexadecimal characters), then preserve them across redeploys.
Set the approved `WHATSAPP_RESERVATION_NUMBER` in international `+countrycode`
format. Add the chosen sender's `SMTP_HOST`, `SMTP_PORT`, `SMTP_USER`,
`SMTP_PASSWORD` and `EMAIL_FROM`. For a showcase, use only the developer-owned
testing sender/recipients until the client provides production contacts.

The Compose-specific proxy address `172.30.42.10` must not be copied to Railway.
Leaving proxy trust empty is a conservative starting point, not a completed
public rate-limiting setup. Before public launch, inspect the deployed network
path and verify trustworthy client IP handling; requests must not all share an
edge IP quota or accept arbitrary spoofed forwarding headers. Railway documents
`X-Real-IP`, but it must not be trusted from every caller without a verified
ingress boundary.

For the full email-enabled deployment, set the pre-deploy command to:

```sh
node dist/cli/production-readiness.js --launch && node dist/cli/migrate.js
```

Set a pre-deploy timeout of 300 seconds. Migrations run privately before the app
starts and stop the release on failure. Deploy the API, then generate its public
domain with target port `4100`. This setup uses public HTTPS browser-to-API calls;
only API-to-PostgreSQL traffic uses the private database URL.

## Enable reservations on the website

Update `raha-web`:

```dotenv
VITE_API_BASE_URL=https://${{raha-api.RAILWAY_PUBLIC_DOMAIN}}
VITE_ENABLE_RESERVATIONS=true
```

Redeploy the website because Vite embeds these values at build time. The API base
is the origin only, without `/api` or `/backend`; frontend requests already append
`/v1/...`. SPA fallback covers admin, customer recovery and email check-in routes.
There are no R2/SMTP/database secrets in the web image or browser bundle.

## Bootstrap, content and validation

- Create the first admin through a one-off private operator session using the
  compiled `dist/cli/bootstrap-admin.js`. Do not run bootstrap in pre-deploy or put
  its password/authenticator secret in shared deployment logs. Remove temporary
  admin password variables from the running API afterward. Normal production MFA
  remains required.
- `node dist/cli/seed-hotels.js` adds six **inactive draft hotel names only**, with
  no rooms, rates or inventory. Import or configure the approved catalogue and
  real room photos, then create future inventory/rates and publish through admin.
  Demo seeding cannot be enabled on the production-mode showcase. Do not import
  developer test bookings/accounts or make historical notifications send again.
- Configure each hotel's approved email recipients and the admin's separate
  confirmation/check-in preferences. Customer emails use the booking's address.
- Visit API `/health` and `/v1/checkout/config`; expect `{ "ok": true }` and
  `{ "mode": "whatsapp" }`. Open the website, sign in, upload an image and verify
  its R2 object, publication, permissions and persistence across a redeploy.
- Complete the three journeys in `WHATSAPP_RELEASE.md` on the hosted system:
  quote/confirmation/email recovery, last-room conflict/staff check-in, and
  support/cancellation/failure recovery. Verify real inbox delivery and reminder
  timing, not only SMTP acceptance.
- Enable database backups and test a restore. Verify client IP/rate limits,
  monitoring, credentials and final public policies before launch. The configuration
  alone does not establish production readiness. Approval of the showcase is
  separate from publishing the permanent client site.
- For a permanent domain, add it to Railway, apply its provided DNS records and
  update `PUBLIC_SITE_URL`, `ALLOWED_ORIGINS` and the frontend API URL as needed.
  Redeploy and retest staff check-in links. Existing emails retain their old URLs.

## Handover

For the no-cost developer showcase, redeploy the same release in the client's paid
account and migrate only approved data/configuration. Do not import historical test
notifications or developer test accounts. Back up any data selected for migration.
Direct ownership transfer is an alternative only when both accounts have the
required paid subscriptions; the developer is not required to buy one for this demo.
R2 stays in the client's Cloudflare account; its saved object keys must remain
available. Verify database, domains, repository access, email and images after
migration, and have the client grant the developer continued access if wanted.

## Sources

- <https://docs.railway.com/quick-start>
- <https://docs.railway.com/deployments/monorepo>
- <https://docs.railway.com/builds/dockerfiles>
- <https://docs.railway.com/databases/postgresql>
- <https://docs.railway.com/deployments/pre-deploy-command>
- <https://docs.railway.com/networking/outbound-networking>
- <https://docs.railway.com/pricing/free-plan>
- <https://docs.railway.com/networking/public-networking/specs-and-limits>
- <https://docs.railway.com/projects#transferring-projects>
