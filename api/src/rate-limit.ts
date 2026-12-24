import { pool } from './db.js';
import { rateLimitSubjectHash } from './security.js';

export type PublicRateLimitScope = 'booking_hold' | 'checkout_session' | 'support_message' | 'admin_login'
  | 'recovery_request' | 'recovery_subject' | 'recovery_verify' | 'credential_reauth'
  | 'customer_access_request' | 'customer_access_subject' | 'customer_access_verify' | 'payment_verify' | 'cancellation_request' | 'hotel_image_upload' | 'hotel_check_in';

export async function consumePublicRateLimit(scope: PublicRateLimitScope, clientIp: string, limit: number, windowSeconds: number) {
  await pool.query(`DELETE FROM public_rate_limits WHERE ctid IN (
    SELECT ctid FROM public_rate_limits WHERE window_end < now() - interval '1 day' ORDER BY window_end LIMIT 50)`);
  const subjectHash = rateLimitSubjectHash(clientIp);
  const result = await pool.query<{ attempts: number; retry_after_seconds: number }>(
    `INSERT INTO public_rate_limits (scope,subject_hash,attempts,window_end)
       VALUES ($1,$2,1,now() + ($4 * interval '1 second'))
     ON CONFLICT (scope,subject_hash) DO UPDATE SET
       attempts=CASE WHEN public_rate_limits.window_end<=now() THEN 1
                     ELSE LEAST(public_rate_limits.attempts+1,$3+1) END,
       window_end=CASE WHEN public_rate_limits.window_end<=now()
                       THEN now() + ($4 * interval '1 second')
                       ELSE public_rate_limits.window_end END
     RETURNING attempts,GREATEST(1,CEIL(EXTRACT(EPOCH FROM window_end-now())))::integer AS retry_after_seconds`,
    [scope, subjectHash, limit, windowSeconds]);
  return {
    allowed: result.rows[0]!.attempts <= limit,
    retryAfterSeconds: result.rows[0]!.retry_after_seconds
  };
}
