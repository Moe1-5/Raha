# Backend source layout

The API is a standalone TypeScript/Fastify application inside `api/`.
The repository's root `src/` remains the React frontend; it is not server code.

```text
api/
├── src/
│   ├── server.ts             # Process startup, configuration and shutdown
│   ├── app.ts                # Fastify construction and module composition
│   ├── http/
│   │   ├── authentication.ts # Admin/staff sessions and hotel assignment checks
│   │   ├── validation.ts     # Shared request parsing and common field schemas
│   │   ├── error-handler.ts  # Safe, consistent HTTP error responses
│   │   └── security-headers.ts # Security headers, CORS and preflight handling
│   ├── routes/
│   │   ├── index.ts          # Explicit feature registration
│   │   ├── health.ts
│   │   ├── hotels.ts         # Public catalog and availability
│   │   ├── holds.ts
│   │   ├── checkout.ts
│   │   ├── webhooks.ts       # Moyasar payment callbacks
│   │   ├── booking-access.ts # Guest booking recovery
│   │   ├── customers.ts     # Passwordless customer accounts and own bookings
│   │   ├── bookings.ts      # Booking details and customer support conversations
│   │   ├── auth.ts          # Admin/staff login, logout and password changes
│   │   ├── staff.ts         # Assigned hotel operations and offline room blocks
│   │   ├── development.ts   # Mock routes; never registered in production
│   │   └── admin/
│   │       ├── hotels.ts
│   │       ├── room-types.ts
│   │       ├── inventory.ts
│   │       ├── bookings.ts
│   │       ├── reports.ts
│   │       ├── customers.ts
│   │       ├── staff.ts
│   │       ├── audit.ts
│   │       ├── support.ts
│   │       ├── payments.ts
│   │       ├── settlements.ts
│   │       └── notifications.ts
│   ├── cli/                  # Migrations, seeding and operator commands
│   ├── checkout.ts           # Payment verification and reconciliation logic
│   ├── inventory.ts          # Transactional holds, rates and room availability
│   ├── bookings.ts           # Booking access and support logic
│   ├── operations.ts         # Calendars, reports and stay transitions
│   ├── customer-accounts.ts  # Customer account access and ownership
│   ├── notifications.ts      # Encrypted email outbox and delivery
│   └── *.test.ts             # Unit, HTTP-contract and integration tests
└── migrations/               # PostgreSQL schema changes
```

Other existing root source modules cover configuration, database transactions,
credentials, recovery, security, pagination and date rules. They remain reusable
services; feature routes import them rather than importing each other.

## Responsibilities

- `app.ts` only constructs Fastify, installs shared HTTP behavior and registers routes.
- `routes/` owns URL registration, authentication checks, input validation and responses.
- Domain modules own reusable business logic and transactional operations. Some small
  endpoint-specific database queries remain in route handlers; this refactor does
  not introduce an unnecessary controller/service/repository layer for each query.
- `http/` holds infrastructure shared across feature routes.
- `server.ts` owns listening, background email delivery and graceful shutdown.

Routes are registered on the same Fastify instance through explicit functions.
This preserves the existing global error handler, CORS/security hooks, body-size
limit and synchronous `buildApp()` interface. Splitting files does not change URL
prefixes, authorization, payment rules or response contracts.

## Adding an endpoint

1. Put it in its feature's route module, not `app.ts`.
2. Reuse shared parsing, authentication and hotel-assignment helpers where needed.
3. Put reusable business operations in a domain module, maintaining existing
   transaction boundaries and audit requirements.
4. Register a new feature module in `routes/index.ts` if required.
5. Update the explicit route contract in `src/routes.test.ts` and add behavior tests.

## Local checks

Run these from the `api/` directory using Bun:

```powershell
bun run typecheck
bun run test
bun run build
```

Integration tests create database records. Use only a disposable PostgreSQL
database, set `DATABASE_URL` explicitly, then run `bun run migrate` followed by
`bun run test:integration`. Never use the live or normal development database.
