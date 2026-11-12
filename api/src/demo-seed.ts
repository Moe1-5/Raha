import { pool,transaction } from './db.js';
import { ApiError } from './errors.js';
import { financeReauth,type FinanceCredentials } from './finance-security.js';
import { hashPassword } from './security.js';
import { audit } from './inventory.js';
import { demoSeedingEnabled } from './demo-environment.js';
export { demoSeedingEnabled } from './demo-environment.js';

export const demoProfiles={preview:{customers:120,bookings:600},dense:{customers:2000,bookings:10000}} as const;
export async function seedDemo(input:FinanceCredentials&{profile:keyof typeof demoProfiles;runId:string}) {
  if(!demoSeedingEnabled())throw new ApiError(404,'Demo seeding is unavailable in this environment');
  const size=demoProfiles[input.profile];
  const customerPassword=process.env.DEMO_CUSTOMER_PASSWORD;
  if(!customerPassword||customerPassword.length<16)throw new ApiError(503,'Demo customer password is not configured');
  const hash=await hashPassword(customerPassword);
  return transaction(async client=>{
    await financeReauth(client,input);
    if(!(await client.query('SELECT pg_try_advisory_xact_lock(20261014,4178) AS locked')).rows[0].locked)throw new ApiError(409,'Another demo seed is running');
    const previous=(await client.query('SELECT profile,counts FROM demo_seed_runs WHERE id=$1',[input.runId])).rows[0];
    if(previous){if(previous.profile!==input.profile)throw new ApiError(409,'Seed attempt belongs to a different profile');return {runId:input.runId,...previous.counts,reused:true};}
    const total=Number((await client.query("SELECT count(*) AS n FROM bookings WHERE guest_email LIKE 'demo-%@example.invalid'")).rows[0].n);
    if(total+size.bookings>30000)throw new ApiError(409,'Demo is at its 30000-booking limit; use a fresh demo database');
    const rooms=(await client.query("SELECT r.id FROM room_types r JOIN hotels h ON h.id=r.hotel_id WHERE h.is_active AND r.is_active ORDER BY h.slug,r.name_en")).rows.map(r=>r.id);
    if(!rooms.length)throw new ApiError(409,'Import the production demo catalogue first');
    await client.query("SET LOCAL statement_timeout='120s'");
    await client.query(`CREATE TEMP TABLE demo_customers ON COMMIT DROP AS SELECT n,gen_random_uuid() AS id,
      'demo-'||$1||'-'||n||'@example.invalid' AS email,'DEMO Guest '||n AS name
      FROM generate_series(1,$2::integer) n`,[input.runId,size.customers]);
    await client.query(`INSERT INTO customer_accounts(id,email,full_name,phone,password_hash)
      SELECT id,email,name,'+00000000000',$1 FROM demo_customers`,[hash]);
    await client.query(`CREATE TEMP TABLE demo_bookings ON COMMIT DROP AS SELECT g.n,c.id AS customer_id,c.email,c.name,
      ($1::uuid[])[((g.n-1)%cardinality($1::uuid[]))+1] AS room_id,
      gen_random_uuid() AS hold_id,gen_random_uuid() AS checkout_id,gen_random_uuid() AS payment_id,gen_random_uuid() AS booking_id,
      (10000+(g.n%8)*2500)*3 AS amount,
      (ARRAY['confirmed','checked_in','checked_out','no_show','cancelled'])[g.n%5+1] AS status,
      CASE WHEN g.n%5 IN (0,4) THEN current_date+1+(g.n%30) WHEN g.n%5=1 THEN current_date-1
        WHEN g.n%5=2 THEN current_date-10-(g.n%30) ELSE current_date-5 END AS check_in
      FROM generate_series(1,$2::integer) g(n) JOIN demo_customers c ON c.n=((g.n-1)%$3::integer)+1`,[rooms,size.bookings,size.customers]);
    await client.query(`INSERT INTO booking_holds(id,room_type_id,check_in,check_out,room_count,guest_count,total_halalas,subtotal_halalas,status,expires_at,idempotency_key)
      SELECT hold_id,room_id,check_in,check_in+3,1,2,amount,amount,'converted',now(),hold_id::text FROM demo_bookings`);
    await client.query(`INSERT INTO hold_nights(hold_id,stay_date,price_halalas) SELECT hold_id,check_in+d,amount/3 FROM demo_bookings CROSS JOIN generate_series(0,2) d`);
    await client.query(`INSERT INTO checkout_sessions(id,hold_id,guest_name,guest_email,guest_phone,client_token_hash,idempotency_key,status,expires_at,customer_id)
      SELECT checkout_id,hold_id,name,email,'+00000000000',encode(digest(gen_random_uuid()::text,'sha256'),'hex'),checkout_id::text,'pending',now()+interval '1 hour',customer_id FROM demo_bookings`);
    await client.query(`INSERT INTO payment_attempts(id,hold_id,checkout_id,provider,provider_reference,amount_halalas,status,idempotency_key)
      SELECT payment_id,hold_id,checkout_id,'mock','demo-payment-'||payment_id,amount,'paid',payment_id::text FROM demo_bookings`);
    await client.query(`INSERT INTO bookings(id,hold_id,room_type_id,guest_name,guest_email,guest_phone,check_in,check_out,room_count,guest_count,total_halalas,status,access_token_hash,customer_id,funding_payment_attempt_id,cancelled_at)
      SELECT booking_id,hold_id,room_id,name,email,'+00000000000',check_in,check_in+3,1,2,amount,status,
        encode(digest(gen_random_uuid()::text,'sha256'),'hex'),customer_id,payment_id,CASE WHEN status='cancelled' THEN now() END FROM demo_bookings`);
    await client.query(`INSERT INTO booking_nights(booking_id,stay_date,price_halalas) SELECT booking_id,check_in+d,amount/3 FROM demo_bookings CROSS JOIN generate_series(0,2) d`);
    await client.query(`UPDATE checkout_sessions c SET booking_id=b.booking_id,status='confirmed' FROM demo_bookings b WHERE c.id=b.checkout_id`);
    await client.query(`INSERT INTO cancellation_requests(booking_id,idempotency_key,reason,status,decision_note,reviewed_by,decided_at)
      SELECT booking_id,gen_random_uuid(),'DEMO cancellation request for testing',CASE WHEN status='cancelled' THEN 'approved' WHEN n%10=0 THEN 'declined' ELSE 'pending' END,
      CASE WHEN status='cancelled' OR n%10=0 THEN 'DEMO policy decision, no real refund' END,
      CASE WHEN status='cancelled' OR n%10=0 THEN $1::uuid END,
      CASE WHEN status='cancelled' OR n%10=0 THEN now() END FROM demo_bookings WHERE status='cancelled' OR (status='confirmed' AND n%10 IN (0,5))`,[input.adminId]);
    await client.query(`INSERT INTO hotel_settlement_entries(booking_id,hotel_id,gross_halalas,hotel_share_halalas,status,admin_note,updated_by)
      SELECT b.booking_id,r.hotel_id,b.amount,CASE WHEN b.n%3=0 THEN b.amount/2 END,
      CASE WHEN b.n%3=0 THEN 'recorded' ELSE 'pending' END,'DEMO allocation only, not a real hotel agreement',$1 FROM demo_bookings b JOIN room_types r ON r.id=b.room_id`,[input.adminId]);
    await client.query(`INSERT INTO payment_refunds(id,payment_attempt_id,idempotency_key,amount_halalas,reason,status,execution_mode,execution_outcome,reference,created_by,updated_by)
      SELECT id,payment_id,gen_random_uuid(),amount/5,'DEMO refund policy example',
      CASE WHEN n%20=4 THEN 'succeeded' WHEN n%20=8 THEN 'uncertain' ELSE 'draft' END,
      CASE WHEN n%20 IN (4,8) THEN 'simulation' END,CASE WHEN n%20=4 THEN 'succeeded' WHEN n%20=8 THEN 'uncertain' END,
      CASE WHEN n%20 IN (4,8) THEN 'mock-refund-'||id::text END,$1,$1
      FROM (SELECT b.*,gen_random_uuid() AS id FROM demo_bookings b WHERE n%20 IN (4,8,12)) b`,[input.adminId]);
    await client.query(`CREATE TEMP TABLE demo_payout_lines ON COMMIT DROP AS SELECT s.id AS settlement_id,s.hotel_id,s.hotel_share_halalas,
      ((row_number() OVER(PARTITION BY s.hotel_id ORDER BY s.id)-1)%5)::integer AS bucket
      FROM hotel_settlement_entries s JOIN demo_bookings b ON b.booking_id=s.booking_id
      WHERE b.status='checked_out' AND s.status='recorded' AND b.n%20 NOT IN (4,8,12)`);
    await client.query(`CREATE TEMP TABLE demo_payouts ON COMMIT DROP AS SELECT gen_random_uuid() AS id,hotel_id,bucket,sum(hotel_share_halalas)::integer AS amount,
      (ARRAY['draft','succeeded','uncertain','failed','voided'])[bucket+1] AS status FROM demo_payout_lines GROUP BY hotel_id,bucket`);
    await client.query(`INSERT INTO hotel_payout_batches(id,hotel_id,idempotency_key,amount_halalas,note,status,execution_mode,execution_outcome,reference,created_by,updated_by)
      SELECT id,hotel_id,gen_random_uuid(),amount,'DEMO hotel payout - no real money',status,
      CASE WHEN status IN ('succeeded','uncertain','failed') THEN 'simulation' END,
      CASE WHEN status IN ('succeeded','uncertain','failed') THEN status END,
      CASE WHEN status IN ('succeeded','uncertain','failed') THEN 'mock-payout-'||id END,$1,$1 FROM demo_payouts`,[input.adminId]);
    await client.query(`INSERT INTO hotel_payout_items(batch_id,settlement_id,amount_halalas,released_at)
      SELECT p.id,l.settlement_id,l.hotel_share_halalas,CASE WHEN p.status IN ('failed','voided') THEN now() END
      FROM demo_payout_lines l JOIN demo_payouts p USING(hotel_id,bucket)`);
    await client.query(`UPDATE hotel_settlement_entries s SET status='settled',settlement_mode='simulation',settled_at=now()
      FROM demo_payout_lines l JOIN demo_payouts p USING(hotel_id,bucket) WHERE s.id=l.settlement_id AND p.status='succeeded'`);
    await client.query(`INSERT INTO support_threads(id,booking_id,status) SELECT gen_random_uuid(),booking_id,CASE WHEN n%4=0 THEN 'closed' ELSE 'open' END FROM demo_bookings WHERE n%3=0`);
    await client.query(`INSERT INTO support_messages(thread_id,sender_kind,message) SELECT t.id,'customer','DEMO: Please confirm arrival time and transport options.' FROM support_threads t JOIN demo_bookings b ON b.booking_id=t.booking_id`);
    await client.query(`INSERT INTO discount_codes(code,kind,value,starts_at,ends_at,max_uses,created_by)
      SELECT 'DEMO-'||upper(substr($1,1,8))||'-'||n,CASE WHEN n%2=0 THEN 'fixed' ELSE 'percentage' END,
      CASE WHEN n%2=0 THEN 2000 ELSE 10 END,now()-interval '1 day',now()+interval '90 days',10000,$2 FROM generate_series(1,10) n`,[input.runId,input.adminId]);
    await client.query(`INSERT INTO email_outbox(deduplication_key,kind,recipient,state,last_error_code)
      SELECT 'demo-notice-'||booking_id,'booking_confirmation',email,'failed','DEMO_SYNTHETIC_NOTICE_NO_DELIVERY' FROM demo_bookings WHERE n%5=0`);
    await client.query(`INSERT INTO audit_events(actor_user_id,action,target_type,target_id,details)
      SELECT $1,'demo.booking_seed','booking',booking_id::text,'{"synthetic":true,"noRealPayment":true}' FROM demo_bookings`,[input.adminId]);
    const counts={customers:size.customers,bookings:size.bookings,hotelSource:'production',synthetic:true};
    await client.query('INSERT INTO demo_seed_runs(id,profile,created_by,counts) VALUES($1,$2,$3,$4)',[input.runId,input.profile,input.adminId,JSON.stringify(counts)]);
    await audit(client,input.adminId,'demo.seed','demo_seed',input.runId,counts);
    return {runId:input.runId,...counts,reused:false};
  });
}
export async function demoSeedStatus() {
  if(!demoSeedingEnabled())throw new ApiError(404,'Demo seeding is unavailable in this environment');
  return {profiles:demoProfiles,runs:(await pool.query('SELECT id,profile,counts,created_at AS "createdAt" FROM demo_seed_runs ORDER BY created_at DESC LIMIT 20')).rows};
}
