# One-command local review (Docker + Bun)

This is development/review configuration, not a production deployment. It mirrors
the separate database/backend/frontend + Compose Watch pattern from GasMoney.

## Start

Keep Docker Desktop open. From PowerShell:

```powershell
cd C:\Users\albad\Desktop\company-project\Raha
docker compose up --watch
```

Docker builds the development images, starts PostgreSQL, applies pending review
database migrations, starts the API, and then starts the frontend. It also copies
source edits into the containers: Vite reloads the frontend; tsx restarts the API.
Migration edits restart the API and rerun its idempotent migration runner.
Dependency manifest/lockfile changes rebuild the corresponding container.

This setup requires current Docker Desktop/Compose (2.32+ for initial sync).
Host Node/Bun installations are not required to run it. Both development images
use Bun 1.2.21 for installation and commands, with Node 22 for Vite/tsx.

The default Compose project is **raha-local**. The database service configuration
is inherited unchanged from `api/compose.yaml`, preserving the existing
`raha-local_raha_postgres_data` volume and loopback port 55434. Never run
`docker compose down -v` unless you intentionally want to delete that database.

The existing host-run review on ports 4176/4101 can stay running while this Docker
version uses ports **4177/4102**. Both review APIs use the SAME `raha_review` data,
so edits in either review screen are visible in both. Normal `raha` data is not
seeded or migrated by this configuration.

## Environment files

Keep your existing `api/.env`: Compose loads it automatically, without copying
it into an image. No repeated PowerShell environment assignments are required.
Container-specific values in `compose.yaml` override it for this isolated review:

- The database hostname is `postgres`, not `127.0.0.1` (inside a container,
  loopback points to that container, not the database).
- The database name is always `raha_review`.
- Payment keys are cleared and live payment stays disabled; synthetic no-card
  checkout is enabled. The known review signing keys preserve current demo access.
- Local emails are captured by the Mailpit container at
  `http://127.0.0.1:8026`. Registration, password recovery and booking/support
  notices can be tested without SMTP credentials. Nothing is sent to real inboxes.
  The SMTP port is internal to Docker; the inbox UI is loopback-only. Its messages
  are temporary and disappear when the container is recreated.
- The frontend receives only optional public `.env.local` configuration and an
  explicit `/backend` URL; no private API environment variables are sent to it.

For a new clone, copy `api/.env.example` to `api/.env` once. If the review database
does not exist, startup creates it and seeds demo accounts once. Existing databases
are never reseeded, reset, or overwritten. If an existing review database is empty
or bootstrap was interrupted, investigate it before manually seeding.

After changing `.env` or Compose settings, stop watch with Ctrl+C and rerun
`docker compose up --watch`; a plain container restart does not reload `env_file`.
When adding dependencies, use Bun to update the appropriate `bun.lock` alongside
`package.json`. The existing pnpm locks/production Dockerfile are left unchanged;
the new development images use Bun's frozen lockfiles.

## Review pages and accounts

- Site/hotels: http://127.0.0.1:4177/book
- Shared login: http://127.0.0.1:4177/login
- Customer: http://127.0.0.1:4177/account
- Admin: http://127.0.0.1:4177/admin
- Staff: http://127.0.0.1:4177/staff
- API health: http://127.0.0.1:4102/health

All three synthetic demo accounts use `LocalReviewOnly2026!`:

| Role | Email |
| --- | --- |
| Admin | review-admin@example.invalid |
| Staff | review-staff@example.invalid |
| Customer | review-customer@example.invalid |

Admin/staff still require authenticator verification. In a second terminal at
the repository root, obtain current six-digit codes for ONLY these two demo users:

```powershell
docker compose exec backend bun docker/review-codes.ts
```

Codes change approximately every 30 seconds. The helper does not print stored
authenticator secrets, change credentials, or read any normal/production account.
Use the clearly labeled demo hotel for a full no-charge booking walkthrough.

## Stop, inspect, and rebuild

```powershell
# Stop frontend/backend only; leave the existing shared database running.
docker compose stop frontend backend

# Status and logs.
docker compose ps
docker compose logs --tail 100 backend frontend

# Explicit rebuild, if needed.
docker compose up --build --watch
```

`docker compose down` removes this project's containers/network, not the database
volume. It also stops the shared PostgreSQL container, so the older host-run review
cannot access its database until you start Compose again. Prefer `stop frontend
backend` if continuing the host-run review.

Nothing here publishes a site, starts ngrok, enables real payments, or deploys
the backend. Host ports bind only to loopback.
