import {pool} from '../db.js';
import {databaseUrl,isProduction} from '../config.js';
import {totpCode} from '../security.js';
// QA helper can only read synthetic payout fixtures, never application accounts.
if(isProduction||!/^\/raha_remaining_test_[a-f0-9]+$/.test(new URL(databaseUrl()).pathname))throw new Error('Disposable payout test database required');
try {
  const row=(await pool.query(`SELECT u.email,u.totp_secret,p.id AS payout_id,p.hotel_id FROM hotel_payout_batches p JOIN users u ON u.id=p.created_by
    WHERE u.email LIKE 'payout-%@example.invalid' AND p.status='draft' ORDER BY p.created_at LIMIT 1`)).rows[0];
  if(!row)throw new Error('Run payout integration tests first');
  process.stdout.write(JSON.stringify({email:row.email,code:totpCode(row.totp_secret),payoutId:row.payout_id,hotelId:row.hotel_id})+'\n');
} finally {await pool.end();}
