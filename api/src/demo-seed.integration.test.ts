import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes,randomUUID } from 'node:crypto';
import { pool } from './db.js';
import { databaseUrl } from './config.js';
import { hashPassword,tokenHash,newTotpSecret } from './security.js';
import { seedDemo,demoSeedingEnabled } from './demo-seed.js';
import { buildApp } from './app.js';

test('production-baseline demo seeding is isolated, additive, dense, transactional and admin-only',async t=>{
  assert.match(new URL(databaseUrl()).pathname,/^\/raha_remaining_test_[a-f0-9]+$/);
  const before={...process.env};
  Object.assign(process.env,{NODE_ENV:'test',DEV_DEMO_SEEDING:'true',DEV_BROWSER_MOCK:'true',DEV_FINANCE_SIMULATION:'true',DEV_LOCAL_MAILPIT:'true',SMTP_HOST:'mailpit',DEMO_CUSTOMER_PASSWORD:'SyntheticCustomerOnly2026!',MOYASAR_SECRET_KEY:'',MOYASAR_PUBLISHABLE_KEY:'',MOYASAR_WEBHOOK_SECRET:'',MOYASAR_LIVE:'false',ENABLE_LIVE_BOOKING:'false'});
  const app=buildApp(),password='SyntheticDemoAdminOnly2026!',hash=await hashPassword(password),session=randomBytes(32).toString('base64url');
  const admin=(await pool.query("INSERT INTO users(email,password_hash,role,totp_secret) VALUES($1,$2,'admin',$3) RETURNING id",[`demo-admin-${randomUUID()}@example.invalid`,hash,newTotpSecret()])).rows[0].id;
  await pool.query("INSERT INTO sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 hour')",[admin,tokenHash(session)]);
  const hotel=(await pool.query("SELECT id,name_en FROM hotels WHERE slug='verta-hotel-mahbas'")).rows[0];
  const baselineCount=Number((await pool.query('SELECT count(*) AS n FROM bookings')).rows[0].n);
  await pool.query('UPDATE hotels SET is_active=true WHERE id=$1',[hotel.id]);
  await pool.query("INSERT INTO room_types(hotel_id,name_ar,name_en,name_tr,max_guests,is_active) VALUES($1,'تجريبي','DEMO double','DEMO oda',2,true)",[hotel.id]);
  const input={adminId:admin,adminPassword:password,profile:'preview' as const,runId:randomUUID()},headers={authorization:`Bearer ${session}`};
  try {
    await t.test('review/production/real payments and external email configurations fail closed',async()=>{
      assert.equal(demoSeedingEnabled(),true);
      for(const change of [{NODE_ENV:'production'},{DATABASE_URL:databaseUrl().replace(/raha_remaining_test_[a-f0-9]+/,'raha_review')},{DEV_DEMO_SEEDING:'false'},{MOYASAR_SECRET_KEY:'configured'},{SMTP_HOST:'smtp.example.com'}])assert.equal(demoSeedingEnabled({...process.env,...change}),false);
    });
    await t.test('anonymous, wrong-role, malformed acknowledgment and wrong-password seeding are rejected',async()=>{
      const payload={...input,acknowledge:'SYNTHETIC DATA ONLY'};delete (payload as any).adminId;
      assert.equal((await app.inject({method:'POST',url:'/v1/admin/demo/seed',payload})).statusCode,401);
      assert.equal((await app.inject({method:'POST',url:'/v1/admin/demo/seed',headers,payload:{...payload,acknowledge:'YES'}})).statusCode,400);
      assert.equal((await app.inject({method:'POST',url:'/v1/admin/demo/seed',headers,payload:{...payload,adminPassword:'wrong'}})).statusCode,400);
      await pool.query("UPDATE users SET role='hotel_staff' WHERE id=$1",[admin]);
      assert.equal((await app.inject({url:'/v1/admin/demo',headers})).statusCode,403);
      await pool.query("UPDATE users SET role='admin' WHERE id=$1",[admin]);
    });
    await t.test('preview creates synthetic records across admin sections and preserves hotel names',async()=>{
      const result=await seedDemo(input);assert.equal(result.bookings,600);assert.equal(result.customers,120);
      assert.equal((await pool.query('SELECT name_en FROM hotels WHERE id=$1',[hotel.id])).rows[0].name_en,hotel.name_en);
      for(const table of ['bookings','customer_accounts','support_threads','support_messages','cancellation_requests','payment_refunds','hotel_settlement_entries','hotel_payout_batches','hotel_payout_items','discount_codes','email_outbox','audit_events'])assert.ok(Number((await pool.query(`SELECT count(*) AS n FROM ${table}`)).rows[0].n)>0,table);
      assert.equal((await pool.query("SELECT p.id FROM payment_attempts p JOIN bookings b ON b.hold_id=p.hold_id WHERE b.guest_email LIKE 'demo-%@example.invalid' AND p.provider<>'mock'")).rowCount,0);
    });
    await t.test('retries cannot duplicate data or change the selected profile',async()=>{
      const n=Number((await pool.query('SELECT count(*) AS n FROM bookings')).rows[0].n);
      assert.equal((await seedDemo(input)).reused,true);
      assert.equal(Number((await pool.query('SELECT count(*) AS n FROM bookings')).rows[0].n),n);
      await assert.rejects(seedDemo({...input,profile:'dense'}),/different profile/);
    });
    await t.test('dense adds 10000 bookings without clearing or changing an existing booking',async()=>{
      const original=(await pool.query('SELECT id,total_halalas,status FROM bookings LIMIT 1')).rows[0];
      const result=await seedDemo({...input,profile:'dense',runId:randomUUID()});assert.equal(result.bookings,10000);
      assert.deepEqual((await pool.query('SELECT id,total_halalas,status FROM bookings WHERE id=$1',[original.id])).rows[0],original);
      assert.equal(Number((await pool.query('SELECT count(*) AS n FROM bookings')).rows[0].n),baselineCount+10600);
      const status=await app.inject({url:'/v1/admin/demo',headers});assert.equal(status.statusCode,200,status.body);assert.equal(status.json().runs.length,2);
    });
    await t.test('refund references, payout snapshots, booking nights and test notices are internally consistent',async()=>{
      assert.equal((await pool.query("SELECT id FROM payment_refunds WHERE created_by=$1 AND reference IS NOT NULL AND reference<>'mock-refund-'||id",[admin])).rowCount,0);
      assert.equal((await pool.query("SELECT p.id FROM hotel_payout_batches p JOIN hotel_payout_items i ON i.batch_id=p.id WHERE p.created_by=$1 GROUP BY p.id HAVING p.amount_halalas<>sum(i.amount_halalas)",[admin])).rowCount,0);
      assert.equal((await pool.query("SELECT b.id FROM bookings b JOIN booking_nights n ON n.booking_id=b.id WHERE b.guest_email LIKE 'demo-%@example.invalid' GROUP BY b.id HAVING b.total_halalas<>sum(n.price_halalas)")).rowCount,0);
      assert.equal((await pool.query("SELECT id FROM email_outbox WHERE deduplication_key LIKE 'demo-notice-%' AND (recipient NOT LIKE '%@example.invalid' OR encrypted_payload IS NOT NULL)")).rowCount,0);
    });
    await t.test('a busy seed lock rejects another attempt without partial rows',async()=>{
      const gate=await pool.connect(),before=Number((await pool.query('SELECT count(*) AS n FROM bookings')).rows[0].n);
      try{await gate.query('BEGIN');await gate.query('SELECT pg_advisory_xact_lock(20261014,4178)');
        await assert.rejects(seedDemo({...input,runId:randomUUID()}),/Another demo seed is running/);
        assert.equal(Number((await pool.query('SELECT count(*) AS n FROM bookings')).rows[0].n),before);
      }finally{await gate.query('ROLLBACK');gate.release();}
    });
  }finally{await app.close();await pool.end();for(const key of Object.keys(process.env))if(!(key in before))delete process.env[key];Object.assign(process.env,before);}
});
