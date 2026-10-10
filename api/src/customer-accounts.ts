import { randomInt, randomUUID, timingSafeEqual } from "node:crypto";
import { pool, transaction } from "./db.js";
import { ApiError } from "./errors.js";
import {
  emailReady,
  queueEmail,
  validateEmailConfiguration,
} from "./notifications.js";
import {
  hashPassword,
  randomToken,
  rateLimitSubjectHash,
  tokenHash,
} from "./security.js";
import { consumePublicRateLimit } from "./rate-limit.js";
import { audit } from "./inventory.js";

function codeHash(id: string, code: string) {
  if (
    !process.env.BOOKING_ACCESS_SECRET ||
    process.env.BOOKING_ACCESS_SECRET.length < 32
  )
    throw new ApiError(503, "Customer sign-in is not configured");
  return rateLimitSubjectHash(`customer-access:${id}:${code}`);
}

export async function requestCustomerAccess(
  inputEmail: string,
  password?: string,
  profile?: { fullName?: string; phone?: string },
) {
  validateEmailConfiguration();
  if (!emailReady())
    throw new ApiError(
      503,
      "Email sign-in is unavailable. Guest booking remains available.",
    );
  const email = inputEmail.trim().toLowerCase();
  const challengeId = randomUUID();
  const result = {
    challengeId,
    message:
      "If sign-in is available for this email, a code will be sent. The code expires in 15 minutes.",
  };
  const code = randomInt(0, 100_000_000).toString().padStart(8, "0");
  const hashed = codeHash(challengeId, code);
  const passwordHash = password ? await hashPassword(password) : null;
  const limit = await consumePublicRateLimit(
    "customer_access_subject",
    email,
    3,
    15 * 60,
  );
  if (!limit.allowed) return result;
  await transaction(async (client) => {
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,5))", [
      email,
    ]);
    const reserved = await client.query(
      "SELECT id FROM users WHERE lower(email)=$1",
      [email],
    );
    if (reserved.rowCount) return;
    const account = await client.query<{
      is_active: boolean;
      password_hash: string | null;
    }>(
      "SELECT is_active,password_hash FROM customer_accounts WHERE lower(email)=$1",
      [email],
    );
    // Registration is not a password reset and must never overwrite a password.
    if (
      account.rows[0]?.is_active === false ||
      (passwordHash && account.rows[0]?.password_hash)
    )
      return;
    const expiresAt = new Date(Date.now() + 15 * 60_000);
    await client.query(
      "INSERT INTO customer_access_challenges(id,email,code_hash,expires_at,password_hash,full_name,phone) VALUES($1,$2,$3,$4,$5,$6,$7)",
      [challengeId, email, hashed, expiresAt, passwordHash, profile?.fullName ?? null, profile?.phone ?? null],
    );
    await queueEmail(client, {
      key: `customer-access:${challengeId}`,
      kind: "customer_access",
      recipient: email,
      expiresAt,
      subject: "Raha — Customer sign-in code / رمز دخول العميل",
      text: `رمز الدخول / Sign-in code / Giriş kodu:\n\n${code}\n\nصالح لمدة 15 دقيقة. لا تشاركه مع أحد. تجاهل الرسالة إن لم تطلبها.\nExpires in 15 minutes. Do not share this code. Ignore this message if you did not request it.\n15 dakika geçerlidir. Kodu kimseyle paylaşmayın. Talep etmediyseniz mesajı dikkate almayın.`,
    });
  });
  return result;
}

export async function verifyCustomerAccess(challengeId: string, code: string) {
  const expected = codeHash(challengeId, code);
  const result = await transaction(async (client) => {
    const identity = await client.query<{ email: string }>(
      "SELECT email FROM customer_access_challenges WHERE id=$1",
      [challengeId],
    );
    if (!identity.rows[0]) return null;
    const email = identity.rows[0].email;
    await client.query("SELECT pg_advisory_xact_lock(hashtextextended($1,5))", [
      email,
    ]);
    const challenge = await client.query<{
      code_hash: string;
      password_hash: string | null;
      full_name: string | null;
      phone: string | null;
    }>(
      `SELECT code_hash,password_hash,full_name,phone FROM customer_access_challenges
      WHERE id=$1 AND consumed_at IS NULL AND expires_at>clock_timestamp() AND attempts<5 FOR UPDATE`,
      [challengeId],
    );
    if (!challenge.rows[0]) return null;
    if (
      !timingSafeEqual(
        Buffer.from(expected),
        Buffer.from(challenge.rows[0].code_hash),
      )
    ) {
      await client.query(
        "UPDATE customer_access_challenges SET attempts=attempts+1 WHERE id=$1",
        [challengeId],
      );
      return null;
    }
    if (
      (
        await client.query("SELECT id FROM users WHERE lower(email)=$1", [
          email,
        ])
      ).rowCount
    )
      return null;
    await client.query(
      "INSERT INTO customer_accounts(email) VALUES($1) ON CONFLICT (lower(email)) DO NOTHING",
      [email],
    );
    const account = await client.query<{ id: string; is_active: boolean }>(
      "SELECT id,is_active FROM customer_accounts WHERE lower(email)=$1 FOR UPDATE",
      [email],
    );
    if (!account.rows[0]?.is_active) return null;
    const customerId = account.rows[0].id;
    if (challenge.rows[0].password_hash) {
      const updated = await client.query(
        "UPDATE customer_accounts SET password_hash=$2 WHERE id=$1 AND password_hash IS NULL RETURNING id",
        [customerId, challenge.rows[0].password_hash],
      );
      if (!updated.rowCount) return null;
      await client.query('UPDATE customer_accounts SET full_name=COALESCE($2,full_name),phone=COALESCE($3,phone) WHERE id=$1',
        [customerId, challenge.rows[0].full_name, challenge.rows[0].phone]);
    }
    const token = randomToken();
    await client.query(
      "INSERT INTO customer_sessions(customer_id,token_hash,expires_at) VALUES($1,$2,clock_timestamp()+interval '8 hours')",
      [customerId, tokenHash(token)],
    );
    await client.query(
      "UPDATE customer_access_challenges SET consumed_at=now(),password_hash=NULL WHERE email=$1 AND consumed_at IS NULL",
      [email],
    );
    await client.query(
      `UPDATE email_outbox SET state='failed',encrypted_payload=NULL,lease_token=NULL,last_error_code='CODE_CONSUMED'
      WHERE kind='customer_access' AND state<>'sent' AND deduplication_key IN
      (SELECT 'customer-access:'||id::text FROM customer_access_challenges WHERE email=$1)`,
      [email],
    );
    await audit(client, null, "customer.sign_in", "customer", customerId, {});
    return {
      token,
      expiresInSeconds: 28800,
      customer: { id: customerId, email, role: "customer" as const },
    };
  });
  if (!result) throw new ApiError(400, "Invalid or expired sign-in code");
  return result;
}

export async function customerIdentity(authorization: string | undefined) {
  const token = authorization?.startsWith("Bearer ")
    ? authorization.slice(7)
    : "";
  if (token.length < 32 || token.length > 256)
    throw new ApiError(401, "Customer sign-in required");
  const result = await pool.query<{ id: string; email: string; fullName: string | null; phone: string | null }>(
    `SELECT c.id,c.email,c.full_name AS "fullName",c.phone FROM customer_sessions s JOIN customer_accounts c ON c.id=s.customer_id
    WHERE s.token_hash=$1 AND s.expires_at>clock_timestamp() AND c.is_active=true`,
    [tokenHash(token)],
  );
  if (!result.rows[0])
    throw new ApiError(401, "Invalid or expired customer session");
  return result.rows[0];
}

export async function claimGuestBooking(
  customerId: string,
  bookingId: string,
  bookingToken: string,
) {
  if (bookingToken.length < 32 || bookingToken.length > 256)
    throw new ApiError(401, "Booking access token required");
  return transaction(async (client) => {
    const account = await client.query<{ email: string }>(
      "SELECT email FROM customer_accounts WHERE id=$1 AND is_active=true FOR UPDATE",
      [customerId],
    );
    if (!account.rows[0])
      throw new ApiError(401, "Customer account is inactive");
    const booking = await client.query<{ customer_id: string | null }>(
      `SELECT customer_id FROM bookings WHERE id=$1
      AND access_token_hash=$2 AND access_token_expires_at>clock_timestamp() AND lower(guest_email)=lower($3) FOR UPDATE`,
      [bookingId, tokenHash(bookingToken), account.rows[0].email],
    );
    if (
      !booking.rows[0] ||
      (booking.rows[0].customer_id &&
        booking.rows[0].customer_id !== customerId)
    )
      throw new ApiError(404, "Matching guest booking not found");
    const reused = booking.rows[0].customer_id === customerId;
    if (!reused) {
      await client.query("UPDATE bookings SET customer_id=$2 WHERE id=$1", [
        bookingId,
        customerId,
      ]);
      await audit(
        client,
        null,
        "customer.claim_booking",
        "booking",
        bookingId,
        { customerId },
      );
    }
    return { bookingId, claimed: true, reused };
  });
}
