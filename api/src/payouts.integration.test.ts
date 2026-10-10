import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {pool} from './db.js';
import {databaseUrl,isProduction} from './config.js';
import {hashPassword,newTotpSecret,totpCode,tokenHash} from './security.js';
import {buildApp} from './app.js';
import {createPayout,changePayout} from './payouts.js';
import {createRefund,changeRefund} from './refunds.js';
import {adminReport} from './operations.js';

test('hotel payout reservations, snapshots, reconciliation, role/MFA and no real transfers',async t=>{
  assert.ok(!isProduction && /^\/raha_remaining_test_[a-f0-9]+$/.test(new URL(databaseUrl()).pathname),'Dedicated disposable remaining-work test database required');
  Object.assign(process.env,{NODE_ENV:'development',DEV_FINANCE_SIMULATION:'true',DEV_BROWSER_MOCK:'true',MOYASAR_LIVE:'false',ENABLE_LIVE_BOOKING:'false',MOYASAR_SECRET_KEY:'',MOYASAR_PUBLISHABLE_KEY:'',MOYASAR_WEBHOOK_SECRET:''});
  const app=buildApp(),password='SyntheticPayoutReview2026!',hash=await hashPassword(password);
  async function admin(){
    const secret=newTotpSecret(),token=randomBytes(32).toString('base64url');
    const id=(await pool.query("INSERT INTO users(email,password_hash,totp_secret,role) VALUES($1,$2,$3,'admin') RETURNING id",[`payout-${randomUUID()}@example.invalid`,hash,secret])).rows[0].id;
    await pool.query("INSERT INTO sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 hour')",[id,tokenHash(token)]);
    return {id,headers:{authorization:`Bearer ${token}`},credentials:()=>({adminId:id,adminPassword:password,adminTotp:totpCode(secret)})};
  }
  async function fixture(provider='mock',hotelId?:string){
    const actor=await admin();
    const hotel=hotelId??(await pool.query("INSERT INTO hotels(slug,name_ar,name_en,name_tr,city) VALUES($1,'اختبار دفعة','Payout test','Test','makkah') RETURNING id",[`payout-${randomUUID()}`])).rows[0].id;
    const room=(await pool.query("INSERT INTO room_types(hotel_id,name_ar,name_en,name_tr,max_guests) VALUES($1,'غرفة','Room','Oda',2) RETURNING id",[hotel])).rows[0].id;
    const hold=(await pool.query("INSERT INTO booking_holds(room_type_id,check_in,check_out,room_count,guest_count,total_halalas,status,expires_at,idempotency_key) VALUES($1,current_date+1,current_date+2,1,2,10000,'converted',now(),$2) RETURNING id",[room,randomUUID()])).rows[0].id;
    const payment=(await pool.query("INSERT INTO payment_attempts(hold_id,provider,provider_reference,amount_halalas,status,idempotency_key) VALUES($1,$2,$3,10000,'paid',$4) RETURNING id",[hold,provider,randomUUID(),randomUUID()])).rows[0].id;
    const booking=(await pool.query("INSERT INTO bookings(hold_id,room_type_id,guest_name,guest_email,guest_phone,check_in,check_out,room_count,guest_count,total_halalas,status,access_token_hash,funding_payment_attempt_id) VALUES($1,$2,'Payout Guest',$3,'+966500000000',current_date+1,current_date+2,1,2,10000,'confirmed',$4,$5) RETURNING id",[hold,room,`payout-guest-${randomUUID()}@example.invalid`,tokenHash(randomBytes(32).toString('base64url')),payment])).rows[0].id;
    const ledger=(await pool.query("INSERT INTO hotel_settlement_entries(booking_id,hotel_id,gross_halalas,hotel_share_halalas,status) VALUES($1,$2,10000,7000,'recorded') RETURNING id",[booking,hotel])).rows[0].id;
    return {actor,hotel,payment,booking,ledger};
  }
  type Fixture=Awaited<ReturnType<typeof fixture>>;
  const draft=(f:Fixture,key=randomUUID(),ids=[f.ledger],actor=f.actor)=>createPayout({...actor.credentials(),hotelId:f.hotel,settlementIds:ids,note:'Approved synthetic hotel shares',idempotencyKey:key});
  const execute=(f:Fixture,payoutId:string,outcome:'succeeded'|'uncertain'|'failed')=>changePayout({...f.actor.credentials(),payoutId,action:'execute',outcome});
  const patch=(f:Fixture,extra:Record<string,unknown>={},actor=f.actor)=>app.inject({method:'PATCH',url:`/v1/admin/settlements/${f.ledger}`,headers:actor.headers,payload:{adminPassword:password,adminTotp:actor.credentials().adminTotp,hotelShareHalalas:7000,status:'recorded',note:'Approved synthetic share review',...extra}});
  try {
    await t.test('strict input, current credentials and admin-only access',async()=>{
      const f=await fixture(),body={adminPassword:password,adminTotp:f.actor.credentials().adminTotp,hotelId:f.hotel,settlementIds:[f.ledger],note:'Approved synthetic shares'},headers={...f.actor.headers,'idempotency-key':randomUUID()};
      assert.equal((await app.inject({url:'/v1/admin/payouts'})).statusCode,401);
      assert.equal((await app.inject({method:'POST',url:'/v1/admin/payouts',headers,payload:{...body,adminPassword:'wrong'}})).statusCode,400);
      assert.equal((await app.inject({method:'POST',url:'/v1/admin/payouts',headers,payload:{...body,amountHalalas:1}})).statusCode,400);
      assert.equal((await app.inject({method:'POST',url:'/v1/admin/payouts',headers,payload:{...body,settlementIds:[f.ledger,f.ledger]}})).statusCode,400);
      assert.equal((await patch(f,{adminTotp:'bad'})).statusCode,400);
      await pool.query("UPDATE users SET role='hotel_staff' WHERE id=$1",[f.actor.id]);
      assert.equal((await app.inject({url:'/v1/admin/payouts',headers})).statusCode,403);
      await assert.rejects(draft(f),/Reauthentication failed/);
      await pool.query("UPDATE users SET role='admin' WHERE id=$1",[f.actor.id]);
      assert.equal((await app.inject({method:'POST',url:'/v1/admin/payouts',headers,payload:body})).statusCode,201);
      const list=await app.inject({url:`/v1/admin/payouts?hotelId=${f.hotel}`,headers}); assert.equal(list.json().payouts.length,1);
      assert.equal((await app.inject({url:`/v1/admin/payouts/${list.json().payouts[0].id}`,headers})).json().items.length,1);
    });
    await t.test('different-admin contention, bound retries and failed/void release',async()=>{
      const f=await fixture(),other=await admin(),key=randomUUID();
      const attempts=await Promise.allSettled([draft(f,key),draft(f,randomUUID(),[f.ledger],other)]);
      assert.equal(attempts.filter(result=>result.status==='fulfilled').length,1);
      const active=(await pool.query('SELECT batch_id FROM hotel_payout_items WHERE settlement_id=$1 AND released_at IS NULL',[f.ledger])).rows[0].batch_id;
      assert.equal((await patch(f)).statusCode,409);
      await changePayout({...f.actor.credentials(),payoutId:active,action:'void'});
      assert.equal((await changePayout({...f.actor.credentials(),payoutId:active,action:'void'})).reused,true);
      const r=await draft(f); await execute(f,r.id,'failed');
      assert.equal((await execute(f,r.id,'failed')).reused,true);
      const next=await draft(f);
      assert.equal((await createPayout({...f.actor.credentials(),hotelId:f.hotel,settlementIds:[f.ledger],note:'Approved synthetic hotel shares',idempotencyKey:(await pool.query('SELECT idempotency_key FROM hotel_payout_batches WHERE id=$1',[next.id])).rows[0].idempotency_key})).reused,true);
      await assert.rejects(createPayout({...f.actor.credentials(),hotelId:f.hotel,settlementIds:[f.ledger],note:'Different policy review',idempotencyKey:(await pool.query('SELECT idempotency_key FROM hotel_payout_batches WHERE id=$1',[next.id])).rows[0].idempotency_key}),/another payout/);
    });
    await t.test('multi-booking batch snapshots and successful retries never duplicate payout',async()=>{
      const f=await fixture(),g=await fixture('mock',f.hotel),other=await admin(),key=randomUUID();
      const r=await draft(f,key,[g.ledger,f.ledger]); assert.equal(r.amountHalalas,14000);
      const results=await Promise.all([execute(f,r.id,'succeeded'),changePayout({...other.credentials(),payoutId:r.id,action:'execute',outcome:'succeeded'})]);
      assert.deepEqual(results.map(result=>result.reused).sort(),[false,true]);
      assert.equal((await draft(f,key,[f.ledger,g.ledger])).reused,true);
      await assert.rejects(draft(f),/recorded positive/);
      const rows=(await pool.query('SELECT status,settlement_mode,gross_halalas FROM hotel_settlement_entries WHERE id=ANY($1::uuid[])',[[f.ledger,g.ledger]])).rows;
      assert.ok(rows.every(row=>row.status==='settled'&&row.settlement_mode==='simulation'&&row.gross_halalas===10000));
      const report=await adminReport(new Date().toISOString().slice(0,10),new Date(Date.now()+86400000).toISOString().slice(0,10),f.hotel);
      assert.equal(report.totals.manuallySettledHotelShareHalalas,0);
      assert.equal((await pool.query("SELECT count(*)::integer AS count FROM audit_events WHERE target_id=$1 AND action='payout.execute'",[r.id])).rows[0].count,1);
      const audit=JSON.stringify((await pool.query('SELECT details FROM audit_events WHERE target_id=$1',[r.id])).rows);
      assert.equal(audit.includes(password),false); assert.equal(audit.includes('adminTotp'),false);
    });
    await t.test('uncertain result holds shares until reference-bound terminal reconciliation',async()=>{
      const f=await fixture(),r=await draft(f);await execute(f,r.id,'uncertain');
      await assert.rejects(draft(f),/reserved by a payout/);
      await assert.rejects(changePayout({...f.actor.credentials(),payoutId:r.id,action:'void'}),/Only draft/);
      await assert.rejects(execute(f,r.id,'succeeded'),/already been executed/);
      const input={...f.actor.credentials(),payoutId:r.id,action:'reconcile' as const,outcome:'failed' as const,reference:`mock-payout-${r.id}`,note:'Reviewed local simulated failure evidence'};
      await assert.rejects(changePayout({...input,reference:'wrong'}),/reference does not match/);
      await changePayout(input);assert.equal((await changePayout(input)).reused,true);
      await assert.rejects(changePayout({...input,outcome:'succeeded'}),/Only uncertain/);
      const next=await draft(f);await execute(f,next.id,'uncertain');
      await changePayout({...input,payoutId:next.id,reference:`mock-payout-${next.id}`,outcome:'succeeded'});
      assert.equal((await pool.query('SELECT status FROM hotel_settlement_entries WHERE id=$1',[f.ledger])).rows[0].status,'settled');
    });
    await t.test('cancelled, pending, refund-reserved, ambiguous and stale entries require review',async()=>{
      const f=await fixture(),other=await fixture();
      await assert.rejects(draft(f,randomUUID(),[f.ledger,other.ledger]),/one hotel/);
      await pool.query('UPDATE bookings SET funding_payment_attempt_id=NULL WHERE id=$1',[f.booking]);await assert.rejects(draft(f),/funding is ambiguous/);
      await pool.query('UPDATE bookings SET funding_payment_attempt_id=$2 WHERE id=$1',[f.booking,f.payment]);
      const refund=await createRefund({...f.actor.credentials(),paymentAttemptId:f.payment,amountHalalas:1000,reason:'Approved synthetic partial refund',idempotencyKey:randomUUID()});
      await assert.rejects(draft(f),/refund reconciliation/); await changeRefund({...f.actor.credentials(),refundId:refund.id,action:'void'});
      const r=await draft(f);
      await pool.query("INSERT INTO cancellation_requests(booking_id,idempotency_key,reason) VALUES($1,$2,'Travel change review')",[f.booking,randomUUID()]);
      await assert.rejects(execute(f,r.id,'succeeded'),/financial reconciliation/);
      await changePayout({...f.actor.credentials(),payoutId:r.id,action:'void'});
      assert.equal((await patch(f,{reconcileCancellation:true})).statusCode,409);
      await pool.query("UPDATE cancellation_requests SET status='withdrawn',decided_at=clock_timestamp() WHERE booking_id=$1",[f.booking]);
      await pool.query("UPDATE bookings SET status='cancelled',cancelled_at=clock_timestamp() WHERE id=$1",[f.booking]);
      assert.equal((await patch(f)).statusCode,409);await assert.rejects(draft(f),/financial reconciliation/);
      assert.equal((await patch(f,{reconcileCancellation:true})).statusCode,200);
      assert.ok((await draft(f)).id);
    });
    await t.test('manual external records require MFA/reference; simulations never execute real-provider funds',async()=>{
      const f=await fixture();assert.equal((await patch(f,{status:'settled'})).statusCode,400);
      const reference=randomUUID(); assert.equal((await patch(f,{status:'settled',externalReference:reference})).statusCode,200);
      assert.equal((await patch(f)).statusCode,409);
      const g=await fixture();assert.equal((await patch(g,{status:'settled',externalReference:reference})).statusCode,409);
      const real=await fixture('moyasar'),r=await draft(real);await assert.rejects(execute(real,r.id,'succeeded'),/real money execution is disabled/);
      const mock=await fixture(),m=await draft(mock);
      for(const [name,value] of [['NODE_ENV','production'],['DEV_FINANCE_SIMULATION','false'],['DEV_BROWSER_MOCK','false'],['MOYASAR_LIVE','true'],['ENABLE_LIVE_BOOKING','true'],['MOYASAR_SECRET_KEY','sk_test_fixture']] as const){
        const previous=process.env[name];process.env[name]=value;try{await assert.rejects(execute(mock,m.id,'succeeded'),/real money execution is disabled/);}finally{process.env[name]=previous;}
      }
      await execute(mock,m.id,'succeeded');
    });
  } finally {await app.close();await pool.end();}
});
