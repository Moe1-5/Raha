import { pool } from './db.js';
import { consumePublicRateLimit } from './rate-limit.js';

export const operationsLoginWindow = 5 * 60;
export const customerLoginWindow = 15 * 60;

// No client-supplied role or language path can choose a shorter limit.
export async function sharedLoginLimit(email: string, ip: string) {
  const identity = email.trim().toLowerCase();
  const result = await pool.query("SELECT 1 FROM users WHERE lower(email)=$1 AND role IN ('admin','hotel_staff')", [identity]);
  const operations = Boolean(result.rowCount);
  const windowSeconds = operations ? operationsLoginWindow : customerLoginWindow;
  const bucket = operations ? 'operations-v2' : 'customer-v2';
  const network = await consumePublicRateLimit('admin_login', `${bucket}:${ip}`, 20, windowSeconds);
  const subject = await consumePublicRateLimit('credential_reauth', `${bucket}:${identity}`, 10, windowSeconds);
  return {
    allowed: network.allowed && subject.allowed,
    retryAfterSeconds: Math.max(network.allowed ? 0 : network.retryAfterSeconds, subject.allowed ? 0 : subject.retryAfterSeconds),
  };
}
