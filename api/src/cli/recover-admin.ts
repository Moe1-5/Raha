import { pool, transaction } from '../db.js';
import { audit } from '../inventory.js';
import { hashPassword, newTotpSecret } from '../security.js';

// Operator-only recovery. Nothing runs unless the exact target email is confirmed.
try {
  const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
  const password = process.env.ADMIN_PASSWORD;
  if (!email || process.env.ADMIN_RECOVERY_CONFIRM_EMAIL?.trim().toLowerCase() !== email || !password || password.length < 16 || password.length > 200) {
    throw new Error('Set ADMIN_EMAIL, a 16–200 character ADMIN_PASSWORD, and ADMIN_RECOVERY_CONFIRM_EMAIL matching the target admin');
  }
  const secret = newTotpSecret();
  await transaction(async client => {
    const admin = await client.query<{ id: string }>("SELECT id FROM users WHERE lower(email)=$1 AND role='admin' AND is_active=true FOR UPDATE", [email]);
    if (!admin.rows[0]) throw new Error('Active admin account not found');
    await client.query('UPDATE users SET password_hash=$2,totp_secret=$3 WHERE id=$1', [admin.rows[0].id, await hashPassword(password), secret]);
    await client.query('DELETE FROM sessions WHERE user_id=$1', [admin.rows[0].id]);
    await audit(client, null, 'admin.operator_recovery', 'user', admin.rows[0].id, {});
  });
  process.stdout.write(`Admin recovered for ${email}. Store this one-time authenticator secret securely: ${secret}\n`);
  process.stdout.write(`TOTP URI: otpauth://totp/Raha:${encodeURIComponent(email)}?secret=${secret}&issuer=Raha\n`);
} finally { await pool.end(); }
