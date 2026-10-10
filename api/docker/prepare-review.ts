import { Client } from "pg";

// This container entry point can never create, seed, or migrate the normal DB.
const url = new URL(process.env.DATABASE_URL || "");
if (
  process.env.NODE_ENV !== "development" ||
  process.env.DEV_BROWSER_MOCK !== "true" ||
  process.env.MOYASAR_LIVE === "true" ||
  process.env.ENABLE_LIVE_BOOKING === "true" ||
  url.hostname !== "postgres" ||
  url.pathname !== "/raha_review"
) {
  throw new Error("Docker review startup requires the isolated local raha_review database");
}

const maintenanceUrl = new URL(url);
maintenanceUrl.pathname = "/postgres";
const maintenance = new Client({ connectionString: maintenanceUrl.toString() });
let created = false;
await maintenance.connect();
try {
  await maintenance.query("SELECT pg_advisory_lock(617023, 4101)");
  const existing = await maintenance.query(
    "SELECT 1 FROM pg_database WHERE datname = 'raha_review'",
  );
  if (!existing.rowCount) {
    await maintenance.query('CREATE DATABASE "raha_review" ENCODING \'UTF8\' TEMPLATE template0');
    created = true;
  }

  async function run(script: string, hideOutput = false) {
    const child = Bun.spawn(["bun", "run", script], {
      stdout: hideOutput ? "ignore" : "inherit",
      stderr: "inherit",
    });
    if (await child.exited !== 0) throw new Error(`Review startup failed: ${script}`);
  }

  // The migration runner is idempotent and has its own database advisory lock.
  await run("migrate");
  if (created) {
    await run("seed");
    // Do not record the seed command's one-time authenticator secrets in logs.
    await run("seed:review", true);
    const review = new Client({ connectionString: url.toString() });
    await review.connect();
    try {
      const { hashPassword } = await import("../src/security.ts");
      await review.query(
        "INSERT INTO customer_accounts(email,password_hash) VALUES('review-customer@example.invalid',$1) ON CONFLICT (lower(email)) DO NOTHING",
        [await hashPassword(process.env.REVIEW_ADMIN_PASSWORD!)],
      );
    } finally {
      await review.end();
    }
    console.log("Created the isolated review database and synthetic demo accounts. No real payments.");
  } else {
    console.log("Reusing existing review accounts, bookings, and inventory; no reseeding.");
  }
} finally {
  await maintenance.query("SELECT pg_advisory_unlock_all()");
  await maintenance.end();
}
