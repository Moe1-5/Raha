import { test } from "node:test";
import assert from "node:assert/strict";
import { randomBytes, randomUUID } from "node:crypto";
import { buildApp } from "./app.js";
import { pool } from "./db.js";
import { databaseUrl, isProduction } from "./config.js";
import {
  hashPassword,
  newTotpSecret,
  totpCode,
  verifyPassword,
} from "./security.js";
import { deliverPendingEmails, type DeliveryEmail } from "./notifications.js";

test("neutral password login, customer-only verified registration and second-factor isolation", async () => {
  const database = new URL(databaseUrl()).pathname;
  assert.ok(
    !isProduction && (database === "/raha_review" || database.includes("test")),
    "Disposable local review/test database required",
  );
  process.env.BOOKING_ACCESS_SECRET =
    "shared-login-integration-test-secret-20261004";
  process.env.EMAIL_OUTBOX_KEY = randomBytes(32).toString("hex");
  process.env.EMAIL_FROM = "noreply@example.invalid";
  process.env.SMTP_HOST = "127.0.0.1";
  process.env.SMTP_INSECURE_LOCAL = "true";
  const app = buildApp(),
    password = "SharedLoginTestOnly2026!";
  const inbox: DeliveryEmail[] = [],
    email = `shared-customer-${randomUUID()}@example.invalid`;
  const request = (url: string, payload: object) =>
    app.inject({
      method: "POST",
      url,
      payload,
      remoteAddress: `2001:db8:${randomBytes(2).toString("hex")}::1`,
    });
  const login = (email: string, pass = password) =>
    request("/v1/access/login", { email, password: pass });
  try {
    assert.equal(
      (await request("/v1/access/register", { email, password, role: "admin" }))
        .statusCode,
      400,
    );
    const registered = await request("/v1/access/register", {
      email,
      password,
    });
    assert.equal(registered.statusCode, 202, registered.body);
    assert.equal(
      (await login(email)).statusCode,
      401,
      "Unverified registration must not sign in",
    );
    await deliverPendingEmails(async (message) => {
      if (message.recipient === email) inbox.push(message);
    }, 100);
    const code = inbox[0]!.text.match(/\n(\d{8})\n/)![1]!;
    const verified = await request("/v1/customer-access/verify", {
      challengeId: registered.json().challengeId,
      code,
    });
    assert.equal(verified.statusCode, 200, verified.body);
    assert.equal(verified.json().customer.role, "customer");
    assert.equal(
      (
        await request("/v1/customer-access/verify", {
          challengeId: registered.json().challengeId,
          code,
        })
      ).statusCode,
      400,
    );
    const stored = (
      await pool.query(
        "SELECT password_hash FROM customer_accounts WHERE email=$1",
        [email],
      )
    ).rows[0].password_hash;
    assert.notEqual(stored, password);
    assert.equal(await verifyPassword(password, stored), true);
    const customerLogin = await login(email.toUpperCase());
    assert.equal(customerLogin.statusCode, 200);
    assert.equal(customerLogin.json().customer.role, "customer");
    assert.equal(customerLogin.json().verificationRequired, false);
    const denied = await app.inject({
      method: "GET",
      url: "/v1/admin/hotels",
      headers: { authorization: `Bearer ${customerLogin.json().token}` },
    });
    assert.equal(denied.statusCode, 401);
    assert.equal((await login(email, "wrong-password")).statusCode, 401);
    const hash = await hashPassword(password);
    for (const role of ["admin", "hotel_staff"] as const) {
      const teamEmail = `shared-${role}-${randomUUID()}@example.invalid`,
        secret = newTotpSecret();
      const user = (
        await pool.query(
          "INSERT INTO users(email,password_hash,role,totp_secret) VALUES($1,$2,$3,$4) RETURNING id",
          [teamEmail, hash, role, secret],
        )
      ).rows[0];
      const first = await login(teamEmail);
      assert.equal(first.statusCode, 200);
      assert.equal(first.json().verificationRequired, true);
      assert.equal(first.json().token, undefined);
      assert.equal(first.json().user, undefined);
      const verifiedTeam = await request("/v1/access/verify", {
        challengeToken: first.json().challengeToken,
        code: totpCode(secret),
      });
      assert.equal(verifiedTeam.statusCode, 200);
      assert.equal(verifiedTeam.json().user.role, role);
      assert.equal(
        (
          await request("/v1/access/verify", {
            challengeToken: first.json().challengeToken,
            code: totpCode(secret),
          })
        ).statusCode,
        401,
      );
      const stale = await login(teamEmail);
      await pool.query("UPDATE users SET password_hash=$2 WHERE id=$1", [
        user.id,
        await hashPassword("ChangedCredentialTestOnly!"),
      ]);
      assert.equal(
        (
          await request("/v1/access/verify", {
            challengeToken: stale.json().challengeToken,
            code: totpCode(secret),
          })
        ).statusCode,
        401,
        "Reset invalidates password-stage challenges",
      );
      await pool.query("UPDATE users SET password_hash=$2 WHERE id=$1", [
        user.id,
        hash,
      ]);
      const locked = await login(teamEmail),
        challengeToken = locked.json().challengeToken;
      const wrong = ["000000", "111111", "222222"].find(
        (c) =>
          ![-30000, 0, 30000].some(
            (offset) => totpCode(secret, Date.now() + offset) === c,
          ),
      )!;
      for (let i = 0; i < 5; i++)
        assert.equal(
          (await request("/v1/access/verify", { challengeToken, code: wrong }))
            .statusCode,
          401,
        );
      assert.equal(
        (
          await request("/v1/access/verify", {
            challengeToken,
            code: totpCode(secret),
          })
        ).statusCode,
        401,
        "Five invalid attempts consume access",
      );
      const reserved = await request("/v1/access/register", {
        email: teamEmail,
        password,
      });
      assert.equal(reserved.statusCode, 202);
      assert.equal(
        (
          await pool.query("SELECT id FROM customer_accounts WHERE email=$1", [
            teamEmail,
          ])
        ).rowCount,
        0,
      );
      const expiring = await login(teamEmail);
      await pool.query(
        "UPDATE login_challenges SET expires_at=now()-interval '1 second' WHERE user_id=$1",
        [user.id],
      );
      assert.equal(
        (
          await request("/v1/access/verify", {
            challengeToken: expiring.json().challengeToken,
            code: totpCode(secret),
          })
        ).statusCode,
        401,
      );
    }
    const before = (
      await pool.query(
        "SELECT password_hash FROM customer_accounts WHERE email=$1",
        [email],
      )
    ).rows[0].password_hash;
    await request("/v1/access/register", {
      email,
      password: "DifferentRegistrationTestOnly!",
    });
    assert.equal(
      (
        await pool.query(
          "SELECT password_hash FROM customer_accounts WHERE email=$1",
          [email],
        )
      ).rows[0].password_hash,
      before,
      "Registration cannot reset existing credentials",
    );
    assert.equal(
      (await login(`unknown-${randomUUID()}@example.invalid`)).statusCode,
      401,
    );
  } finally {
    await app.close();
    await pool.end();
  }
});
