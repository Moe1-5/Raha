/** Browser QA against disposable test data only; never the user's review DB. */
import { pool } from '../db.js';
import { databaseUrl, isProduction } from '../config.js';
import { hashPassword, totpCode } from '../security.js';
if (isProduction || !/^\/raha_remaining_test_[a-f0-9]+$/.test(new URL(databaseUrl()).pathname)) throw new Error('Disposable remaining-work test DB only');
try {
  const admin = (await pool.query("SELECT email,totp_secret FROM users WHERE email LIKE 'cancel-%' AND role='admin' ORDER BY created_at DESC LIMIT 1")).rows[0];
  const booking = (await pool.query("SELECT id FROM bookings WHERE guest_email LIKE 'booking-%' AND status='confirmed' ORDER BY created_at DESC LIMIT 1")).rows[0];
  if (!admin || !booking) throw new Error('Run cancellation integration tests first');
  const customer = (await pool.query(`INSERT INTO customer_accounts(email,password_hash,full_name,phone)
    VALUES('cancel-browser-review@example.invalid',$1,'Browser Review Customer','+966500000098')
    ON CONFLICT (lower(email)) DO UPDATE SET is_active=true,password_hash=$1 RETURNING id`, [await hashPassword('SyntheticCancellationReview2026!')])).rows[0];
  await pool.query('UPDATE bookings SET customer_id=$2 WHERE id=$1', [booking.id, customer.id]);
  console.log(JSON.stringify({ adminEmail: admin.email, adminCode: totpCode(admin.totp_secret), bookingId: booking.id }));
} finally { await pool.end(); }
