/** Synthetic browser fixtures only; cannot run against the user review DB. */
import { pool } from '../db.js';
import { databaseUrl, isProduction } from '../config.js';
import { hashPassword, totpCode } from '../security.js';
if (isProduction || !/^\/raha_remaining_test_[a-f0-9]+$/.test(new URL(databaseUrl()).pathname)) throw new Error('Disposable remaining-work test DB only');
try {
  const admin = (await pool.query("SELECT email,totp_secret FROM users WHERE email LIKE 'finance-%' AND role='admin' ORDER BY created_at DESC LIMIT 1")).rows[0];
  const booking = (await pool.query("SELECT b.id FROM bookings b JOIN payment_refunds f ON f.payment_attempt_id=b.funding_payment_attempt_id WHERE b.guest_name='Finance Guest' AND f.status IN ('succeeded','uncertain') ORDER BY f.created_at DESC LIMIT 1")).rows[0];
  if (!admin || !booking) throw new Error('Run refund integration tests first');
  const customer = (await pool.query(`INSERT INTO customer_accounts(email,password_hash,full_name,phone) VALUES('finance-browser-review@example.invalid',$1,'Synthetic Finance Customer','+966500000097')
    ON CONFLICT (lower(email)) DO UPDATE SET is_active=true,password_hash=$1 RETURNING id`, [await hashPassword('SyntheticFinanceReview2026!')])).rows[0];
  await pool.query('UPDATE bookings SET customer_id=$2 WHERE id=$1',[booking.id,customer.id]);
  console.log(JSON.stringify({ adminEmail:admin.email,adminCode:totpCode(admin.totp_secret),bookingId:booking.id }));
} finally { await pool.end(); }
