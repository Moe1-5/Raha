# Raha reservation API

See [the reservation system guide](../RESERVATION_SYSTEM.md) for setup, roles, local demo, checkout, and launch gates. This API is local-only; it is not included in the Vercel frontend deployment.

The API is TypeScript/Fastify with PostgreSQL migrations in `migrations/`. Main routes are in `src/app.ts`:

- Public: hotel catalog, live availability, 15-minute idempotent holds, checkout sessions, and verified Moyasar callback/webhook handling.
- Customer: private booking lookup and in-app support conversation. No self-service cancellation.
- Raha admin: hotels, room types, nightly inventory/rates, staff and assignments, bookings, support, audit, payment exceptions, and a manual hotel-settlement ledger.
- Hotel staff: assigned hotels only, inventory blocks, arrivals/departures, check-in/check-out/no-show. No payment or admin access.

Run `pnpm typecheck`, `pnpm test`, and `pnpm build`. For integration tests use a **disposable UTF-8 PostgreSQL database**, run `pnpm migrate`, then `pnpm test:integration`. Never run integration tests against production data.
