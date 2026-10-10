import { randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { transaction, type Queryable } from './db.js';
import { ApiError } from './errors.js';
import { audit } from './inventory.js';
import { emailReady, queueEmail, validateEmailConfiguration } from './notifications.js';
import { consumePublicRateLimit } from './rate-limit.js';
import { hashPassword, rateLimitSubjectHash, tokenHash, verifyPassword } from './security.js';

type Account = { id: string; email: string; password_hash: string | null; is_active: boolean };
const fallbackHash = 'scrypt:00000000000000000000000000000000:' + '0'.repeat(128);
function resetHash(id: string, code: string) {
  if (!process.env.BOOKING_ACCESS_SECRET || process.env.BOOKING_ACCESS_SECRET.length < 32)
    throw new ApiError(503, 'Password recovery is not configured');
  return rateLimitSubjectHash(`customer-password-reset:${id}:${code}`);
}

/** Changing credentials revokes every session and all outstanding emailed codes. */
async function revokeCredentials(client: Queryable, account: Account) {
  await client.query('DELETE FROM customer_sessions WHERE customer_id=$1', [account.id]);
  await client.query('UPDATE customer_password_resets SET consumed_at=now() WHERE customer_id=$1 AND consumed_at IS NULL', [account.id]);
  await client.query('UPDATE customer_access_challenges SET consumed_at=now(),password_hash=NULL WHERE lower(email)=lower($1) AND consumed_at IS NULL', [account.email]);
  await client.query(`UPDATE email_outbox SET state='failed',encrypted_payload=NULL,lease_token=NULL,last_error_code='CODE_CONSUMED'
    WHERE recipient=lower($1) AND state<>'sent' AND (kind='customer_access' OR (kind='account_security' AND deduplication_key LIKE 'customer-password-reset:%'))`, [account.email]);
}

export async function requestPasswordReset(inputEmail: string) {
  validateEmailConfiguration();
  if (!emailReady()) throw new ApiError(503, 'Password recovery email is unavailable. Please contact support.');
  const email = inputEmail.trim().toLowerCase(), challengeId = randomUUID();
  const result = { challengeId, message: 'If a customer account is eligible, a password recovery code will be sent. It expires in 15 minutes.' };
  const code = randomInt(0, 100_000_000).toString().padStart(8, '0');
  const codeHash = resetHash(challengeId, code);
  const limit = await consumePublicRateLimit('customer_access_subject', `password-reset:${email}`, 3, 900);
  if (!limit.allowed) return result;
  await transaction(async client => {
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,5))', [email]);
    // Email recovery must never reset admin/staff credentials or disclose their role.
    if ((await client.query('SELECT id FROM users WHERE lower(email)=$1', [email])).rowCount) return;
    const account = (await client.query<Account>('SELECT id,email,password_hash,is_active FROM customer_accounts WHERE lower(email)=$1 FOR UPDATE', [email])).rows[0];
    if (!account?.is_active || !account.password_hash) return;
    await client.query('UPDATE customer_password_resets SET consumed_at=now() WHERE customer_id=$1 AND consumed_at IS NULL', [account.id]);
    await client.query(`UPDATE email_outbox SET state='failed',encrypted_payload=NULL,lease_token=NULL,last_error_code='CODE_SUPERSEDED'
      WHERE kind='account_security' AND recipient=$1 AND state<>'sent' AND deduplication_key LIKE 'customer-password-reset:%'`, [email]);
    const expiresAt = new Date(Date.now() + 900_000);
    await client.query('INSERT INTO customer_password_resets(id,customer_id,code_hash,credential_stamp,expires_at) VALUES($1,$2,$3,$4,$5)',
      [challengeId, account.id, codeHash, tokenHash(account.password_hash), expiresAt]);
    await queueEmail(client, { key: `customer-password-reset:${challengeId}`, kind: 'account_security', recipient: email, expiresAt,
      subject: 'Raha — Password recovery / استعادة كلمة المرور',
      text: `رمز استعادة كلمة المرور / Password recovery code / Parola kurtarma kodu:\n\n${code}\n\nصالح لمدة 15 دقيقة. لا تشاركه. إن لم تطلب تغيير كلمة المرور فتجاهل هذه الرسالة.\nValid for 15 minutes. Never share it. Ignore this message if you did not request a password reset.\n15 dakika geçerlidir. Kodu paylaşmayın. Talep etmediyseniz mesajı dikkate almayın.` });
  });
  return result;
}

export async function completePasswordReset(challengeId: string, code: string, password: string) {
  const expected = resetHash(challengeId, code);
  const newHash = await hashPassword(password);
  const changed = await transaction(async client => {
    const identity = (await client.query<{ email: string }>('SELECT c.email FROM customer_password_resets r JOIN customer_accounts c ON c.id=r.customer_id WHERE r.id=$1', [challengeId])).rows[0];
    if (!identity) return false;
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,5))', [identity.email.toLowerCase()]);
    const account = (await client.query<Account>('SELECT id,email,password_hash,is_active FROM customer_accounts WHERE lower(email)=lower($1) FOR UPDATE', [identity.email])).rows[0];
    const challenge = (await client.query<{ code_hash: string; credential_stamp: string }>(`SELECT code_hash,credential_stamp FROM customer_password_resets
      WHERE id=$1 AND consumed_at IS NULL AND expires_at>clock_timestamp() AND attempts<5 FOR UPDATE`, [challengeId])).rows[0];
    if (!account?.is_active || !account.password_hash || !challenge || challenge.credential_stamp !== tokenHash(account.password_hash)) return false;
    if ((await client.query('SELECT id FROM users WHERE lower(email)=lower($1)', [identity.email])).rowCount) return false;
    if (!timingSafeEqual(Buffer.from(expected), Buffer.from(challenge.code_hash))) {
      await client.query('UPDATE customer_password_resets SET attempts=attempts+1 WHERE id=$1', [challengeId]);
      return false; // Commit failed attempts, including the fifth one.
    }
    await client.query('UPDATE customer_accounts SET password_hash=$2 WHERE id=$1', [account.id, newHash]);
    await revokeCredentials(client, account);
    await audit(client, null, 'customer.password_reset', 'customer', account.id, {});
    return true;
  });
  if (!changed) throw new ApiError(400, 'Invalid or expired password recovery code');
  return { ok: true, signInRequired: true };
}

export async function changeCustomerPassword(customerId: string, currentPassword: string, newPassword: string) {
  const newHash = await hashPassword(newPassword);
  await transaction(async client => {
    const identity = (await client.query<{ email: string }>('SELECT email FROM customer_accounts WHERE id=$1', [customerId])).rows[0];
    if (!identity) throw new ApiError(401, 'Invalid or expired customer session');
    await client.query('SELECT pg_advisory_xact_lock(hashtextextended($1,5))', [identity.email.toLowerCase()]);
    const account = (await client.query<Account>('SELECT id,email,password_hash,is_active FROM customer_accounts WHERE id=$1 FOR UPDATE', [customerId])).rows[0];
    const valid = await verifyPassword(currentPassword, account?.password_hash ?? fallbackHash);
    if (!valid || !account?.is_active) throw new ApiError(400, 'Current password is incorrect');
    await client.query('UPDATE customer_accounts SET password_hash=$2 WHERE id=$1', [customerId, newHash]);
    await revokeCredentials(client, account);
    await audit(client, null, 'customer.password_change', 'customer', customerId, {});
  });
  return { ok: true, signInRequired: true };
}
