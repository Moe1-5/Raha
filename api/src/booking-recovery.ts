import { randomInt, randomUUID, timingSafeEqual } from 'node:crypto';
import { pool, transaction } from './db.js';
import { ApiError } from './errors.js';
import { emailReady, queueEmail, validateEmailConfiguration } from './notifications.js';
import { randomToken, rateLimitSubjectHash, tokenHash } from './security.js';
import { consumePublicRateLimit } from './rate-limit.js';
import { audit } from './inventory.js';

function recoveryHash(id: string, code: string): string {
  if (!process.env.BOOKING_ACCESS_SECRET || process.env.BOOKING_ACCESS_SECRET.length < 32) throw new ApiError(503, 'Booking recovery is not configured');
  return rateLimitSubjectHash(`booking-recovery:${id}:${code}`);
}

export async function requestBookingRecovery(bookingId: string, email: string): Promise<{ recoveryId: string; message: string }> {
  validateEmailConfiguration();
  if (!emailReady()) throw new ApiError(503, 'Email recovery is currently unavailable. Please contact support.');
  const recoveryId = randomUUID();
  const result = { recoveryId, message: 'If the booking details match, a recovery code will be emailed. The code expires in 15 minutes.' };
  const code = randomInt(0, 100_000_000).toString().padStart(8, '0');
  const codeHash = recoveryHash(recoveryId, code);
  const limit = await consumePublicRateLimit('recovery_subject', bookingId.toLowerCase(), 3, 15 * 60);
  if (!limit.allowed) return result;
  await transaction(async client => {
    const booking = await client.query<{ id: string; guest_email: string }>(
      'SELECT id,guest_email FROM bookings WHERE id=$1 AND lower(guest_email)=lower($2)', [bookingId, email.trim()]);
    if (!booking.rows[0]) return;
    const expiresAt = new Date(Date.now() + 15 * 60_000);
    await client.query(`INSERT INTO booking_access_recoveries (id,booking_id,code_hash,expires_at) VALUES ($1,$2,$3,$4)`, [recoveryId, bookingId, codeHash, expiresAt]);
    await queueEmail(client, {
      key: `recovery:${recoveryId}`, kind: 'booking_recovery', recipient: booking.rows[0].guest_email, expiresAt,
      subject: 'Raha — Booking recovery code / رمز استعادة الحجز',
      text: `رمز استعادة الحجز / Booking recovery code / Rezervasyon kurtarma kodu:\n\n${code}\n\nBooking reference: ${bookingId}\n\nصالح لمدة 15 دقيقة. لا تشارك الرمز مع أحد.\nExpires in 15 minutes. Do not share this code. If you did not request it, ignore this message.\n15 dakika geçerlidir. Kodu kimseyle paylaşmayın. Talep etmediyseniz bu mesajı dikkate almayın.`
    });
  });
  return result;
}

export async function recoverBookingAccess(recoveryId: string, code: string) {
  const expectedHash = recoveryHash(recoveryId, code);
  const recovered = await transaction(async client => {
    const identity = await client.query<{ booking_id: string }>('SELECT booking_id FROM booking_access_recoveries WHERE id=$1', [recoveryId]);
    if (!identity.rows[0]) return null;
    const bookingId = identity.rows[0].booking_id;
    // Serialize all challenges for this booking before consuming any of them.
    await client.query('SELECT id FROM bookings WHERE id=$1 FOR UPDATE', [bookingId]);
    const row = await client.query<{ code_hash: string }>(`SELECT code_hash FROM booking_access_recoveries
      WHERE id=$1 AND consumed_at IS NULL AND expires_at>now() AND attempts<5 FOR UPDATE`, [recoveryId]);
    if (!row.rows[0]) return null;
    if (!timingSafeEqual(Buffer.from(row.rows[0].code_hash), Buffer.from(expectedHash))) {
      await client.query('UPDATE booking_access_recoveries SET attempts=attempts+1 WHERE id=$1', [recoveryId]);
      return null;
    }
    const accessToken = randomToken();
    await client.query(`UPDATE bookings SET access_token_hash=$2,access_token_expires_at=now()+interval '90 days' WHERE id=$1`, [bookingId, tokenHash(accessToken)]);
    await client.query('UPDATE booking_access_recoveries SET consumed_at=now() WHERE booking_id=$1 AND consumed_at IS NULL', [bookingId]);
    await client.query(`UPDATE email_outbox SET state='failed',encrypted_payload=NULL,last_error_code='RECOVERY_CONSUMED',lease_token=NULL
      WHERE state IN ('pending','sending','failed') AND kind='booking_recovery'
      AND deduplication_key IN (SELECT 'recovery:'||id::text FROM booking_access_recoveries WHERE booking_id=$1)`, [bookingId]);
    await audit(client, null, 'booking.access_recovered', 'booking', bookingId, {});
    return { bookingId, accessToken, expiresInSeconds: 90 * 86_400 };
  });
  if (!recovered) throw new ApiError(400, 'Invalid or expired recovery code');
  return recovered;
}
