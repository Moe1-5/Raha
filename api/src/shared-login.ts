import { transaction } from "./db.js";
import { ApiError } from "./errors.js";
import { demoPasswordLoginEnabled, pilotPasswordLoginEnabled } from './demo-environment.js';
import {
  randomToken,
  tokenHash,
  verifyPassword,
  verifyTotp,
} from "./security.js";

const fallbackHash =
  "scrypt:00000000000000000000000000000000:" + "0".repeat(128);
type User = {
  id: string;
  email: string;
  role: "admin" | "hotel_staff";
  password_hash: string;
  totp_secret: string;
  is_active: boolean;
};
export const credentialStamp = (
  user: Pick<User, "password_hash" | "totp_secret">,
) => tokenHash(`${user.password_hash}:${user.totp_secret}`);

/** The server chooses the identity; a public request never supplies a role. */
export async function sharedLogin(email: string, password: string) {
  return transaction(async (client) => {
    const identity = email.trim().toLowerCase();
    const users = await client.query<User>(
      "SELECT id,email,role,password_hash,totp_secret,is_active FROM users WHERE lower(email)=$1 FOR UPDATE",
      [identity],
    );
    const customers = await client.query<{
      id: string;
      email: string;
      password_hash: string | null;
      is_active: boolean;
    }>(
      "SELECT id,email,password_hash,is_active FROM customer_accounts WHERE lower(email)=$1 FOR UPDATE",
      [identity],
    );
    const user = users.rows[0],
      customer = customers.rows[0];
    const valid = await verifyPassword(
      password,
      user?.password_hash ?? customer?.password_hash ?? fallbackHash,
    );
    // Ambiguous identities fail closed rather than choosing the more privileged role.
    if (
      !valid ||
      (user && customer) ||
      (!user && !customer) ||
      (user ?? customer)?.is_active !== true
    )
      throw new ApiError(401, "Invalid credentials");
    const token = randomToken();
    if (user) {
      const pilotLogin = pilotPasswordLoginEnabled();
      if (demoPasswordLoginEnabled() || pilotLogin) {
        await client.query('UPDATE login_challenges SET consumed_at=now() WHERE user_id=$1 AND consumed_at IS NULL', [user.id]);
        await client.query("INSERT INTO sessions(user_id,token_hash,expires_at) VALUES($1,$2,clock_timestamp()+interval '8 hours')", [user.id, tokenHash(token)]);
        await client.query("INSERT INTO audit_events(actor_user_id,action,target_type,target_id,details) VALUES($1,$2,'user',$3,$4::jsonb)",
          [user.id, pilotLogin ? 'pilot.password_login' : 'demo.password_login', user.id, JSON.stringify(pilotLogin ? { pilotOnly: true } : { demoOnly: true })]);
        return {
          verificationRequired: false as const, token, expiresInSeconds: 28800,
          user: { id: user.id, email: user.email, role: user.role },
        };
      }
      await client.query(
        "DELETE FROM login_challenges WHERE expires_at<clock_timestamp()",
      );
      await client.query(
        "INSERT INTO login_challenges(token_hash,user_id,credential_stamp,expires_at) VALUES($1,$2,$3,clock_timestamp()+interval '5 minutes')",
        [tokenHash(token), user.id, credentialStamp(user)],
      );
      return { verificationRequired: true as const, challengeToken: token };
    }
    await client.query(
      "INSERT INTO customer_sessions(customer_id,token_hash,expires_at) VALUES($1,$2,clock_timestamp()+interval '8 hours')",
      [customer!.id, tokenHash(token)],
    );
    return {
      verificationRequired: false as const,
      token,
      expiresInSeconds: 28800,
      customer: {
        id: customer!.id,
        email: customer!.email,
        role: "customer" as const,
      },
    };
  });
}

export async function verifySharedLogin(challengeToken: string, code: string) {
  const result = await transaction(async (client) => {
    const hash = tokenHash(challengeToken);
    const identity = await client.query<{ user_id: string }>(
      "SELECT user_id FROM login_challenges WHERE token_hash=$1",
      [hash],
    );
    if (!identity.rows[0]) return null;
    // Same lock order as credential reset and password login.
    const users = await client.query<User>(
      "SELECT id,email,role,password_hash,totp_secret,is_active FROM users WHERE id=$1 FOR UPDATE",
      [identity.rows[0].user_id],
    );
    const challenges = await client.query<{ credential_stamp: string }>(
      "SELECT credential_stamp FROM login_challenges WHERE token_hash=$1 AND consumed_at IS NULL AND expires_at>clock_timestamp() AND attempts<5 FOR UPDATE",
      [hash],
    );
    const user = users.rows[0],
      challenge = challenges.rows[0];
    if (
      !user?.is_active ||
      !challenge ||
      challenge.credential_stamp !== credentialStamp(user)
    )
      return null;
    if (
      (
        await client.query(
          "SELECT id FROM customer_accounts WHERE lower(email)=lower($1)",
          [user.email],
        )
      ).rowCount
    )
      return null;
    if (!verifyTotp(user.totp_secret, code)) {
      await client.query(
        "UPDATE login_challenges SET attempts=attempts+1 WHERE token_hash=$1",
        [hash],
      );
      return null; // Commit attempt counters; do not throw inside this transaction.
    }
    await client.query(
      "UPDATE login_challenges SET consumed_at=now() WHERE user_id=$1 AND consumed_at IS NULL",
      [user.id],
    );
    const token = randomToken();
    await client.query(
      "INSERT INTO sessions(user_id,token_hash,expires_at) VALUES($1,$2,clock_timestamp()+interval '8 hours')",
      [user.id, tokenHash(token)],
    );
    return {
      token,
      expiresInSeconds: 28800,
      user: { id: user.id, email: user.email, role: user.role },
    };
  });
  if (!result) throw new ApiError(401, "Invalid or expired verification code");
  return result;
}
