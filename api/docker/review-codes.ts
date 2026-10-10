import { Client } from "pg";
import { totpCode } from "../src/security.ts";

const url = new URL(process.env.DATABASE_URL || "");
if (
  process.env.NODE_ENV !== "development" ||
  process.env.DEV_BROWSER_MOCK !== "true" ||
  url.hostname !== "postgres" ||
  url.pathname !== "/raha_review"
) {
  throw new Error("Codes can only be generated for the local Docker review database");
}

const db = new Client({ connectionString: url.toString() });
await db.connect();
try {
  const accounts = await db.query(
    "SELECT email,totp_secret FROM users WHERE email IN ('review-admin@example.invalid','review-staff@example.invalid') AND is_active=true",
  );
  for (const account of accounts.rows) console.log(account.email, totpCode(account.totp_secret));
  if (accounts.rows.length !== 2) throw new Error("Expected both synthetic review accounts");
} finally {
  await db.end();
}
