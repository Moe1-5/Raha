import { pool } from '../db.js';
import { hashPassword, newTotpSecret } from '../security.js';

const email = process.env.ADMIN_EMAIL?.trim().toLowerCase();
const password = process.env.ADMIN_PASSWORD;
if (!email || !password || password.length < 16) throw new Error('ADMIN_EMAIL and ADMIN_PASSWORD (at least 16 characters) are required in .env');

try {
  const existing = await pool.query("SELECT 1 FROM users WHERE role='admin' LIMIT 1");
  if (existing.rowCount) throw new Error('An admin already exists. Bootstrap does not reset credentials.');
  const secret = newTotpSecret();
  const passwordHash = await hashPassword(password);
  await pool.query("INSERT INTO users (email,password_hash,role,totp_secret) VALUES ($1,$2,'admin',$3)", [email, passwordHash, secret]);
  process.stdout.write(`Admin created for ${email}. Configure your authenticator with this secret now: ${secret}\n`);
  process.stdout.write(`TOTP URI: otpauth://totp/Raha:${encodeURIComponent(email)}?secret=${secret}&issuer=Raha\n`);
  process.stdout.write('Store the secret securely; it will not be printed again. Remove ADMIN_PASSWORD from .env after bootstrap.\n');
} finally {
  await pool.end();
}
