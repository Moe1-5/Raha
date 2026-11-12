import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { pool } from './db.js';
import { databaseUrl, isProduction } from './config.js';
import { buildApp } from './app.js';
import { hashPassword, newTotpSecret, totpCode, tokenHash } from './security.js';
import { createRefund, changeRefund, customerRefunds } from './refunds.js';
import { financeSimulationEnabled } from './finance-security.js';
import { requestCancellation, decideCancellation, withdrawCancellation } from './cancellations.js';

test('refund caps, concurrent reservations, ownership, retries, uncertain results and simulation gates', async t => {
  assert.ok(!isProduction && /^\/raha_remaining_test_[a-f0-9]+$/.test(new URL(databaseUrl()).pathname), 'Dedicated disposable remaining-work test database required');
  Object.assign(process.env, { NODE_ENV: 'development', DEV_FINANCE_SIMULATION: 'true', DEV_BROWSER_MOCK: 'true', MOYASAR_LIVE: 'false', ENABLE_LIVE_BOOKING: 'false', MOYASAR_SECRET_KEY: '', MOYASAR_PUBLISHABLE_KEY: '', MOYASAR_WEBHOOK_SECRET: '' });
  const password = 'SyntheticFinanceReview2026!', hash = await hashPassword(password), app = buildApp();
  async function fixture(provider = 'mock') {
    const secret = newTotpSecret(), token = randomBytes(32).toString('base64url'), access = randomBytes(32).toString('base64url');
    const admin = (await pool.query("INSERT INTO users(email,password_hash,totp_secret,role) VALUES($1,$2,$3,'admin') RETURNING id", [`finance-${randomUUID()}@example.invalid`, hash, secret])).rows[0].id;
    await pool.query("INSERT INTO sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 hour')", [admin,tokenHash(token)]);
    const hotel = (await pool.query("INSERT INTO hotels(slug,name_ar,name_en,name_tr,city) VALUES($1,'اختبار مالي','Finance test','Test','makkah') RETURNING id", [`finance-${randomUUID()}`])).rows[0].id;
    const room = (await pool.query("INSERT INTO room_types(hotel_id,name_ar,name_en,name_tr,max_guests) VALUES($1,'غرفة','Room','Oda',2) RETURNING id", [hotel])).rows[0].id;
    const hold = (await pool.query("INSERT INTO booking_holds(room_type_id,check_in,check_out,room_count,guest_count,total_halalas,status,expires_at,idempotency_key) VALUES($1,current_date+1,current_date+2,1,2,10000,'converted',now(),$2) RETURNING id", [room,randomUUID()])).rows[0].id;
    const payment = (await pool.query("INSERT INTO payment_attempts(hold_id,provider,provider_reference,amount_halalas,status,idempotency_key) VALUES($1,$2,$3,10000,'paid',$4) RETURNING id", [hold,provider,randomUUID(),randomUUID()])).rows[0].id;
    const booking = (await pool.query("INSERT INTO bookings(hold_id,room_type_id,guest_name,guest_email,guest_phone,check_in,check_out,room_count,guest_count,total_halalas,status,access_token_hash,funding_payment_attempt_id) VALUES($1,$2,'Finance Guest',$3,'+966500000000',current_date+1,current_date+2,1,2,10000,'confirmed',$4,$5) RETURNING id", [hold,room,`finance-guest-${randomUUID()}@example.invalid`,tokenHash(access),payment])).rows[0].id;
    const ledger = (await pool.query('INSERT INTO hotel_settlement_entries(booking_id,hotel_id,gross_halalas) VALUES($1,$2,10000) RETURNING id', [booking,hotel])).rows[0].id;
    return { admin, payment, hold, booking, ledger, hotel, access, token, credentials: () => ({ adminId: admin, adminPassword: password, adminTotp: totpCode(secret) }) };
  }
  const draft = (f: Awaited<ReturnType<typeof fixture>>, amount = 3000, key = randomUUID()) => createRefund({ ...f.credentials(), paymentAttemptId: f.payment, amountHalalas: amount, reason: 'Approved synthetic refund policy', idempotencyKey: key });
  const change = (f: Awaited<ReturnType<typeof fixture>>, refundId: string, outcome: 'succeeded'|'uncertain'|'failed') => changeRefund({ ...f.credentials(), refundId, action: 'execute', outcome });
  async function rejectCancellation(f: Awaited<ReturnType<typeof fixture>>) {
    const request = await requestCancellation(f.booking, `Bearer ${f.access}`, 'Synthetic cancellation policy review', randomUUID());
    return decideCancellation({...f.credentials(),requestId:request.id,status:'declined',note:'Cancellation rejected under reviewed policy'});
  }
  try {
    await t.test('rejection removes original funding from paginated selection and blocks direct draft requests', async () => {
      const f = await fixture(), headers = {authorization:`Bearer ${f.token}`};
      await rejectCancellation(f);
      const list = await app.inject({url:`/v1/admin/refund-payments?hotelId=${f.hotel}&limit=1`,headers});
      assert.equal(list.statusCode,200,list.body);assert.deepEqual(list.json().payments,[]);
      const response = await app.inject({method:'POST',url:'/v1/admin/refunds',headers:{...headers,'idempotency-key':randomUUID()},
        payload:{adminPassword:password,paymentAttemptId:f.payment,amountHalalas:1000,reason:'Attempt stale original refund form'}});
      assert.equal(response.statusCode,409,response.body);assert.match(response.json().error,/cancellation rejection/);
      await assert.rejects(draft(f),/cancellation rejection/);
      assert.equal((await pool.query('SELECT count(*)::integer AS n FROM payment_refunds WHERE payment_attempt_id=$1',[f.payment])).rows[0].n,0);
      assert.equal((await pool.query('SELECT status,total_halalas FROM bookings WHERE id=$1',[f.booking])).rows[0].status,'confirmed');
    });
    await t.test('pre-existing draft is history-only for execution after rejection but can be voided safely', async () => {
      const f = await fixture(), key = randomUUID(), r = await draft(f,3000,key);
      await rejectCancellation(f);
      const history = await app.inject({url:`/v1/admin/refunds?hotelId=${f.hotel}`,headers:{authorization:`Bearer ${f.token}`}});
      assert.equal(history.statusCode,200,history.body);assert.equal(history.json().refunds[0].refundBlocked,true);
      assert.equal(history.json().refunds[0].id,r.id);
      const stale = await app.inject({method:'POST',url:`/v1/admin/refunds/${r.id}/action`,headers:{authorization:`Bearer ${f.token}`},
        payload:{adminPassword:password,action:'execute',outcome:'succeeded'}});
      assert.equal(stale.statusCode,409,stale.body);
      assert.equal((await draft(f,3000,key)).reused,true,'historical retry does not create another draft');
      assert.equal((await pool.query('SELECT status FROM payment_refunds WHERE id=$1',[r.id])).rows[0].status,'draft');
      assert.equal((await changeRefund({...f.credentials(),refundId:r.id,action:'void'})).status,'voided');
      await assert.rejects(draft(f),/cancellation rejection/);
    });
    await t.test('extra payments remain independent and eligible after original cancellation rejection', async () => {
      const f = await fixture();await rejectCancellation(f);
      const extra = (await pool.query("INSERT INTO payment_attempts(hold_id,provider,provider_reference,amount_halalas,status,idempotency_key) VALUES($1,'mock',$2,10000,'paid',$3) RETURNING id",[f.hold,randomUUID(),randomUUID()])).rows[0].id;
      const list = await app.inject({url:`/v1/admin/refund-payments?hotelId=${f.hotel}&limit=1`,headers:{authorization:`Bearer ${f.token}`}});
      assert.equal(list.statusCode,200,list.body);assert.deepEqual(list.json().payments.map((p:{id:string})=>p.id),[extra]);
      assert.equal(list.json().payments[0].fundingPayment,false);
      const r = await createRefund({...f.credentials(),paymentAttemptId:extra,amountHalalas:10000,reason:'Independent extra payment refund review',idempotencyKey:randomUUID()});
      assert.equal((await change(f,r.id,'succeeded')).status,'succeeded');
      assert.equal((await pool.query('SELECT status FROM payment_attempts WHERE id=$1',[f.payment])).rows[0].status,'paid');
      assert.equal((await customerRefunds(f.booking,`Bearer ${f.access}`)).refundedHalalas,0);
    });
    await t.test('pending or withdrawn requests do not erase rejection; later approval supersedes it', async () => {
      const f = await fixture();await rejectCancellation(f);
      const next = await requestCancellation(f.booking,`Bearer ${f.access}`,'Reconsider cancellation decision please',randomUUID());
      await assert.rejects(draft(f),/cancellation rejection/);
      await withdrawCancellation(f.booking,next.id,`Bearer ${f.access}`);
      await assert.rejects(draft(f),/cancellation rejection/);
      const approved = await requestCancellation(f.booking,`Bearer ${f.access}`,'New evidence for cancellation approval',randomUUID());
      await decideCancellation({...f.credentials(),requestId:approved.id,status:'approved',note:'Approved with newly reviewed policy evidence'});
      assert.ok((await draft(f)).id);
    });
    await t.test('unknown original funding fails closed after rejection even when no hotel share is set', async () => {
      const f = await fixture();await rejectCancellation(f);
      await pool.query('UPDATE bookings SET funding_payment_attempt_id=NULL WHERE id=$1',[f.booking]);
      await assert.rejects(draft(f),/unknown funding requires reconciliation/);
      const list = await app.inject({url:`/v1/admin/refund-payments?hotelId=${f.hotel}`,headers:{authorization:`Bearer ${f.token}`}});
      assert.equal(list.statusCode,200,list.body);assert.deepEqual(list.json().payments,[]);
    });
    await t.test('rejection preserves completed history and allows evidence-bound uncertain reconciliation', async () => {
      const f = await fixture(), completed = await draft(f,1000), uncertain = await draft(f,2000);
      await change(f,completed.id,'succeeded');await change(f,uncertain.id,'uncertain');await rejectCancellation(f);
      assert.equal((await change(f,completed.id,'succeeded')).reused,true);
      assert.equal((await changeRefund({...f.credentials(),refundId:uncertain.id,action:'reconcile',outcome:'succeeded',reference:`mock-refund-${uncertain.id}`,note:'Evidence of already-started simulated refund outcome'})).status,'succeeded');
      const history = await app.inject({url:`/v1/admin/refunds?hotelId=${f.hotel}`,headers:{authorization:`Bearer ${f.token}`}});
      assert.equal(history.statusCode,200,history.body);assert.equal(history.json().refunds.length,2);
      assert.ok(history.json().refunds.every((r:{status:string;refundBlocked:boolean})=>r.status==='succeeded'&&!r.refundBlocked));
      assert.equal((await customerRefunds(f.booking,`Bearer ${f.access}`)).refundedHalalas,3000);
    });
    await t.test('a refund waiting on the booking lock rechecks a newly committed rejection', async () => {
      const f = await fixture(), decisionAdmin = await fixture(), r = await draft(f);
      const cancellation = await requestCancellation(f.booking,`Bearer ${f.access}`,'Synthetic concurrent cancellation decision',randomUUID());
      const gate = await pool.connect();
      let outcome: Promise<{error?: Error; result?: unknown}> | undefined;
      try {
        await gate.query('BEGIN');
        await gate.query('SELECT id FROM bookings WHERE id=$1 FOR UPDATE',[f.booking]);
        // Model the decision transaction while holding its shared booking lock.
        await gate.query("UPDATE cancellation_requests SET status='declined',decision_note='Concurrent reviewed rejection',reviewed_by=$2,decided_at=clock_timestamp() WHERE id=$1",[cancellation.id,decisionAdmin.admin]);
        outcome = change(f,r.id,'succeeded').then(result=>({result}),error=>({error}));
        const deadline = Date.now()+5000;
        let waiting = false;
        while (Date.now()<deadline) {
          waiting = (await pool.query("SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE 'SELECT id,funding_payment_attempt_id,total_halalas FROM bookings%'" )).rowCount!>0;
          if (waiting) break;
        }
        assert.ok(waiting,'Refund execution must wait for the cancellation booking lock');
        await gate.query('COMMIT');
        const settled = await outcome;
        assert.match(settled.error?.message ?? '',/cancellation rejection/);
        assert.equal((await pool.query('SELECT status FROM payment_refunds WHERE id=$1',[r.id])).rows[0].status,'draft');
      } finally {
        await gate.query('ROLLBACK');gate.release();
        if (outcome) await outcome;
      }
    });
    await t.test('strict role, current MFA, amount validation and no public administrative details', async () => {
      const f = await fixture(), headers = { authorization: `Bearer ${f.token}`, 'idempotency-key': randomUUID() }, payload = { paymentAttemptId:f.payment,amountHalalas:1000,reason:'Approved synthetic refund policy',adminPassword:password,adminTotp:f.credentials().adminTotp };
      assert.equal((await app.inject({ url:'/v1/admin/refunds' })).statusCode,401);
      assert.equal((await app.inject({ method:'POST',url:'/v1/admin/refunds',headers,payload:{...payload,adminPassword:'wrong'} })).statusCode,400);
      const wrongTotp = payload.adminTotp === '000000' ? '111111' : '000000';
      assert.equal((await app.inject({ method:'POST',url:'/v1/admin/refunds',headers,payload:{...payload,adminTotp:wrongTotp} })).statusCode,400);
      assert.equal((await app.inject({ method:'POST',url:'/v1/admin/refunds',headers,payload:{...payload,amountHalalas:-1} })).statusCode,400);
      assert.equal((await app.inject({ method:'POST',url:'/v1/admin/refunds',headers,payload:{...payload,role:'admin'} })).statusCode,400);
      await pool.query("UPDATE users SET role='hotel_staff' WHERE id=$1",[f.admin]);
      assert.equal((await app.inject({ url:'/v1/admin/refunds',headers })).statusCode,403);
      await assert.rejects(draft(f),/Reauthentication failed/);
      await pool.query("UPDATE users SET role='admin' WHERE id=$1",[f.admin]);
      const created = await app.inject({ method:'POST',url:'/v1/admin/refunds',headers,payload }); assert.equal(created.statusCode,201,created.body);
      assert.equal((await customerRefunds(f.booking,`Bearer ${f.access}`)).refunds.length,0);
      await assert.rejects(customerRefunds(f.booking,`Bearer ${f.token}`),/Booking not found/);
      await change(f,created.json().id,'succeeded');
      const visible = await customerRefunds(f.booking,`Bearer ${f.access}`); assert.equal(visible.refundedHalalas,1000);
      assert.equal('reason' in visible.refunds[0],false); assert.equal(visible.refunds[0].executionMode,'simulation');
      await pool.query("UPDATE bookings SET access_token_expires_at=now()-interval '1 hour' WHERE id=$1",[f.booking]);
      await assert.rejects(customerRefunds(f.booking,`Bearer ${f.access}`),/Booking not found/);
    });
    await t.test('simultaneous drafts never exceed payment cap; immutable idempotency across payments', async () => {
      const f = await fixture(), secondAdmin = await fixture(), key = randomUUID();
      const attempts = await Promise.allSettled([draft(f,6000),draft({...f,credentials:secondAdmin.credentials},6000)]);
      assert.equal(attempts.filter(v=>v.status==='fulfilled').length,1);
      const created = await draft(f,3000,key); assert.equal((await draft(f,3000,key)).reused,true);
      await assert.rejects(draft(f,2000,key),/another refund/);
      const other = await fixture(); await assert.rejects(draft(other,3000,key),/another refund/);
      assert.equal((await pool.query("SELECT sum(amount_halalas)::integer AS total FROM payment_refunds WHERE payment_attempt_id=$1 AND status='draft'",[f.payment])).rows[0].total,9000);
      await changeRefund({...f.credentials(),refundId:created.id,action:'void'});
      assert.equal((await changeRefund({...f.credentials(),refundId:created.id,action:'void'})).reused,true);
      await assert.rejects(change(f,created.id,'succeeded'),/executed or voided/);
      assert.ok((await draft(f,4000)).id);
    });
    await t.test('partial and full success preserve original booking totals and cannot double refund', async () => {
      const f = await fixture(), first = await draft(f,4000);
      const duplicates = await Promise.all([change(f,first.id,'succeeded'),change(f,first.id,'succeeded')]);
      assert.deepEqual(duplicates.map(v=>v.reused).sort(),[false,true]);
      assert.equal((await pool.query('SELECT status FROM payment_attempts WHERE id=$1',[f.payment])).rows[0].status,'paid');
      const rest = await draft(f,6000); await change(f,rest.id,'succeeded');
      assert.equal((await pool.query('SELECT status FROM payment_attempts WHERE id=$1',[f.payment])).rows[0].status,'refunded');
      await assert.rejects(draft(f,1),/Only paid/);
      assert.equal((await pool.query('SELECT status,total_halalas FROM bookings WHERE id=$1',[f.booking])).rows[0].total_halalas,10000);
      assert.equal((await pool.query('SELECT status FROM bookings WHERE id=$1',[f.booking])).rows[0].status,'confirmed');
      const logs = (await pool.query("SELECT details::text FROM audit_events WHERE target_id=$1",[first.id])).rows.map(v=>v.details).join('');
      assert.equal(logs.includes(password),false); assert.equal(logs.includes('adminTotp'),false);
    });
    await t.test('uncertain reserves funds, cannot be voided or re-executed, evidence-bound reconciliation', async () => {
      const f = await fixture(), r = await draft(f,10000); await change(f,r.id,'uncertain');
      await assert.rejects(draft(f,1),/unreserved payment balance/);
      await assert.rejects(changeRefund({...f.credentials(),refundId:r.id,action:'void'}),/Only draft/);
      await assert.rejects(change(f,r.id,'succeeded'),/executed or voided/);
      const input = {...f.credentials(),refundId:r.id,action:'reconcile' as const,outcome:'failed' as const,reference:`mock-refund-${r.id}`,note:'Reviewed local simulated failure evidence'};
      await assert.rejects(changeRefund({...input,reference:'wrong'}),/reference does not match/);
      assert.equal((await changeRefund(input)).status,'failed'); assert.equal((await changeRefund(input)).reused,true);
      await assert.rejects(changeRefund({...input,outcome:'succeeded'}),/Only uncertain/);
      assert.ok((await draft(f,10000)).id);
      const g = await fixture(), full = await draft(g,10000); await change(g,full.id,'uncertain');
      await changeRefund({...g.credentials(),refundId:full.id,action:'reconcile',outcome:'succeeded',reference:`mock-refund-${full.id}`,note:'Reviewed local simulated success evidence'});
      assert.equal((await pool.query('SELECT status FROM payment_attempts WHERE id=$1',[g.payment])).rows[0].status,'refunded');
    });
    await t.test('refunds and hotel shares cannot consume the same funds, including settled shares', async () => {
      const f = await fixture(); await pool.query("UPDATE hotel_settlement_entries SET hotel_share_halalas=7000,status='settled' WHERE id=$1",[f.ledger]);
      await assert.rejects(draft(f,3001),/consume the hotel share/);
      await change(f,(await draft(f,3000)).id,'succeeded');
      const g = await fixture(); await draft(g,6000);
      const response = await app.inject({method:'PATCH',url:`/v1/admin/settlements/${g.ledger}`,headers:{authorization:`Bearer ${g.token}`},payload:{hotelShareHalalas:5000,status:'recorded',note:'Approved hotel share policy',adminPassword:password,adminTotp:g.credentials().adminTotp}});
      assert.equal(response.statusCode,409,response.body);
    });
    await t.test('an extra payment is independent; missing funding stays conservative', async () => {
      const f = await fixture(); await pool.query("UPDATE hotel_settlement_entries SET hotel_share_halalas=10000,status='recorded' WHERE id=$1",[f.ledger]);
      const extra = (await pool.query("INSERT INTO payment_attempts(hold_id,provider,provider_reference,amount_halalas,status,idempotency_key) VALUES($1,'mock',$2,10000,'paid',$3) RETURNING id",[f.hold,randomUUID(),randomUUID()])).rows[0].id;
      const r = await createRefund({...f.credentials(),paymentAttemptId:extra,amountHalalas:10000,reason:'Refund independent duplicate payment',idempotencyKey:randomUUID()});
      await change(f,r.id,'succeeded');
      assert.equal((await customerRefunds(f.booking,`Bearer ${f.access}`)).refundedHalalas,0);
      assert.equal((await pool.query('SELECT hotel_share_halalas FROM hotel_settlement_entries WHERE id=$1',[f.ledger])).rows[0].hotel_share_halalas,10000);
      await pool.query('UPDATE bookings SET funding_payment_attempt_id=NULL WHERE id=$1',[f.booking]);
      await assert.rejects(draft(f),/funding is ambiguous/);
    });
    await t.test('simultaneous ledger allocation and refund cannot spend overlapping amounts', async () => {
      const f = await fixture(), secondAdmin = await fixture();
      const [refund,ledger] = await Promise.all([
        draft(f,6000).then(()=>201).catch(error=>{ assert.match(error.message,/consume the hotel share/); return 409; }),
        app.inject({method:'PATCH',url:`/v1/admin/settlements/${f.ledger}`,headers:{authorization:`Bearer ${secondAdmin.token}`},payload:{hotelShareHalalas:5000,status:'recorded',note:'Approved hotel allocation policy',adminPassword:password,adminTotp:secondAdmin.credentials().adminTotp}}).then(response=>response.statusCode),
      ]);
      assert.equal([refund,ledger].filter(value=>value===200 || value===201).length,1);
      assert.equal([refund,ledger].filter(value=>value===409).length,1);
    });
    await t.test('real provider and production/live/unconfigured modes cannot execute simulated money', async () => {
      const real = await fixture('moyasar'), r = await draft(real);
      await assert.rejects(change(real,r.id,'succeeded'),/real money execution is disabled/);
      const f = await fixture(), mock = await draft(f);
      for (const [name,value] of [['NODE_ENV','production'],['DEV_FINANCE_SIMULATION','false'],['DEV_BROWSER_MOCK','false'],['MOYASAR_LIVE','true'],['ENABLE_LIVE_BOOKING','true'],['MOYASAR_SECRET_KEY','sk_test_fixture']] as const) {
        const previous=process.env[name]; process.env[name]=value;
        try { assert.equal(financeSimulationEnabled(),false); await assert.rejects(change(f,mock.id,'succeeded'),/real money execution is disabled/); } finally { process.env[name]=previous; }
      }
      assert.equal((await pool.query('SELECT status FROM payment_refunds WHERE id=$1',[mock.id])).rows[0].status,'draft');
      const failed = await change(f,mock.id,'failed'); assert.equal(failed.status,'failed'); assert.ok((await draft(f,10000)).id);
    });
  } finally { await app.close(); await pool.end(); }
});
