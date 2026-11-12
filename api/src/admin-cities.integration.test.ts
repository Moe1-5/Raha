import {test} from 'node:test';
import assert from 'node:assert/strict';
import {randomBytes,randomUUID} from 'node:crypto';
import {pool} from './db.js';
import {databaseUrl,isProduction} from './config.js';
import {buildApp} from './app.js';
import {hashPassword,newTotpSecret,tokenHash} from './security.js';

test('configurable cities and password-only admin actions preserve authorization',async t=>{
  assert.ok(!isProduction&&/^\/raha_remaining_test_[a-f0-9]+$/.test(new URL(databaseUrl()).pathname),'Disposable remaining-work database required');
  Object.assign(process.env,{DEV_FINANCE_SIMULATION:'true',DEV_BROWSER_MOCK:'true',NODE_ENV:'development',MOYASAR_LIVE:'false',ENABLE_LIVE_BOOKING:'false',MOYASAR_SECRET_KEY:'',MOYASAR_PUBLISHABLE_KEY:'',MOYASAR_WEBHOOK_SECRET:''});
  const password='SyntheticCityAdmin2026!',hash=await hashPassword(password),app=buildApp();
  async function account(role='admin'){
    const email=`city-review-${randomUUID()}@example.invalid`,token=randomBytes(32).toString('base64url');
    const id=(await pool.query('INSERT INTO users(email,password_hash,totp_secret,role) VALUES($1,$2,$3,$4) RETURNING id',[email,hash,newTotpSecret(),role])).rows[0].id;
    await pool.query("INSERT INTO sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 hour')",[id,tokenHash(token)]);
    return {id,email,token,headers:{authorization:`Bearer ${token}`}};
  }
  const admin=await account(),staff=await account('hotel_staff');
  const call=(method:'GET'|'POST'|'PATCH',url:string,payload?:object)=>app.inject({method,url,headers:admin.headers,payload});
  let hotel:string,room:string,booking:string,payment:string,ledger:string;
  try {
    await t.test('admin-created cities are validated and appear on published hotels without booking activation',async()=>{
      const city=`jeddah-${randomUUID().slice(0,8)}`,body={slug:city,nameAr:'جدة اختبار',nameEn:'Jeddah test',nameTr:'Cidde test'};
      assert.equal((await app.inject({method:'POST',url:'/v1/admin/cities',payload:body})).statusCode,401);
      assert.equal((await app.inject({method:'POST',url:'/v1/admin/cities',headers:staff.headers,payload:body})).statusCode,403);
      assert.equal((await call('POST','/v1/admin/cities',{...body,slug:'../unsafe'})).statusCode,400);
      assert.equal((await call('POST','/v1/admin/cities',body)).statusCode,201);
      assert.equal((await call('POST','/v1/admin/cities',body)).statusCode,409);
      const cities=(await app.inject({url:'/v1/cities'})).json().cities;assert.deepEqual(cities.slice(0,2).map((c:{id:string})=>c.id),['makkah','madinah']);assert.ok(cities.some((c:{id:string})=>c.id===city));
      const payload={slug:`city-hotel-${randomUUID()}`,nameAr:'فندق اختبار',nameEn:'City hotel test',nameTr:'Test otel',city};
      assert.equal((await call('POST','/v1/admin/hotels',{...payload,city:'unknown'})).statusCode,400);
      const created=await call('POST','/v1/admin/hotels',payload);assert.equal(created.statusCode,201,created.body);hotel=created.json().id;
      await assert.rejects(pool.query("UPDATE hotels SET city='unknown' WHERE id=$1",[hotel]),/foreign key/);
      assert.equal((await call('PATCH',`/v1/admin/hotels/${hotel}`,{isPublished:true})).statusCode,200);
      const published=(await app.inject({url:'/v1/hotel-content'})).json().hotels.find((h:{id:string})=>h.id===hotel);assert.equal(published.city,city);assert.equal(published.cityNameAr,body.nameAr);assert.equal(published.cityNameTr,body.nameTr);
      assert.equal((await app.inject({url:'/v1/hotels'})).json().hotels.some((h:{id:string})=>h.id===hotel),false);
      await call('PATCH',`/v1/admin/hotels/${hotel}`,{isActive:true});
      assert.equal((await app.inject({url:'/v1/hotels'})).json().hotels.find((h:{id:string})=>h.id===hotel).cityNameEn,body.nameEn);
      assert.equal((await call('PATCH',`/v1/admin/hotels/${hotel}`,{city:'unknown'})).statusCode,400);
      assert.equal((await call('GET','/v1/admin/hotels')).json().hotels.find((h:{id:string})=>h.id===hotel).city,city);
      const audit=(await pool.query("SELECT details FROM audit_events WHERE action='city.create' AND target_id=$1",[city])).rows;assert.equal(audit.length,1);
    });
    await t.test('password-only cancellation, ledger, refund and payout actions; missing/wrong passwords still fail',async()=>{
      room=(await pool.query("INSERT INTO room_types(hotel_id,name_ar,name_en,name_tr,max_guests) VALUES($1,'غرفة','Room','Oda',2) RETURNING id",[hotel])).rows[0].id;
      const hold=(await pool.query("INSERT INTO booking_holds(room_type_id,check_in,check_out,room_count,guest_count,total_halalas,status,expires_at,idempotency_key) VALUES($1,current_date+1,current_date+2,1,2,10000,'converted',now(),$2) RETURNING id",[room,randomUUID()])).rows[0].id;
      payment=(await pool.query("INSERT INTO payment_attempts(hold_id,provider,provider_reference,amount_halalas,status,idempotency_key) VALUES($1,'mock',$2,10000,'paid',$3) RETURNING id",[hold,randomUUID(),randomUUID()])).rows[0].id;
      booking=(await pool.query("INSERT INTO bookings(hold_id,room_type_id,guest_name,guest_email,guest_phone,check_in,check_out,room_count,guest_count,total_halalas,status,access_token_hash,funding_payment_attempt_id) VALUES($1,$2,'Synthetic Guest','city-guest@example.invalid','+966500000000',current_date+1,current_date+2,1,2,10000,'confirmed',$3,$4) RETURNING id",[hold,room,tokenHash(randomUUID()),payment])).rows[0].id;
      ledger=(await pool.query('INSERT INTO hotel_settlement_entries(booking_id,hotel_id,gross_halalas) VALUES($1,$2,10000) RETURNING id',[booking,hotel])).rows[0].id;
      const share={hotelShareHalalas:4000,status:'recorded',note:'Synthetic approved share policy',adminPassword:password};
      assert.equal((await call('PATCH',`/v1/admin/settlements/${ledger}`,{...share,adminPassword:'wrong'})).statusCode,400);
      assert.equal((await call('PATCH',`/v1/admin/settlements/${ledger}`,share)).statusCode,200);
      const draft={paymentAttemptId:payment,amountHalalas:1000,reason:'Synthetic approved refund policy',adminPassword:password};
      assert.equal((await call('POST','/v1/admin/refunds',{...draft,adminPassword:undefined})).statusCode,400);
      const refund=await app.inject({method:'POST',url:'/v1/admin/refunds',headers:{...admin.headers,'idempotency-key':randomUUID()},payload:draft});assert.equal(refund.statusCode,201,refund.body);
      assert.equal((await call('POST',`/v1/admin/refunds/${refund.json().id}/action`,{action:'execute',outcome:'succeeded',adminPassword:password})).statusCode,200);
      const batch=await app.inject({method:'POST',url:'/v1/admin/payouts',headers:{...admin.headers,'idempotency-key':randomUUID()},payload:{hotelId:hotel,settlementIds:[ledger],note:'Synthetic payout approval',adminPassword:password}});assert.equal(batch.statusCode,201,batch.body);
      const id=batch.json().id;
      assert.equal((await call('POST',`/v1/admin/payouts/${id}/action`,{action:'execute',outcome:'uncertain',adminPassword:password})).statusCode,200);
      assert.equal((await call('POST',`/v1/admin/payouts/${id}/action`,{action:'reconcile',outcome:'failed',reference:`mock-payout-${id}`,note:'Synthetic failed transfer evidence',adminPassword:password})).statusCode,200);
      const cancel=(await pool.query("INSERT INTO cancellation_requests(booking_id,idempotency_key,reason) VALUES($1,$2,'Synthetic customer cancellation') RETURNING id",[booking,randomUUID()])).rows[0].id;
      assert.equal((await call('POST',`/v1/admin/cancellations/${cancel}/decision`,{status:'approved',note:'Synthetic cancellation approved',adminPassword:password})).statusCode,200);
      assert.equal((await pool.query('SELECT status FROM bookings WHERE id=$1',[booking])).rows[0].status,'cancelled');
    });
    await t.test('password-only staff reset retains sign-in MFA and revokes staff sessions',async()=>{
      const reset=await call('POST',`/v1/admin/staff/${staff.id}/reset-credentials`,{adminPassword:password,newPassword:'SyntheticNewStaff2026!',resetTotp:false,note:'Synthetic staff password reset'});assert.equal(reset.statusCode,200,reset.body);
      assert.equal((await app.inject({url:'/v1/auth/me',headers:staff.headers})).statusCode,401);
      const login=await app.inject({method:'POST',url:'/v1/auth/login',payload:{email:admin.email,password}});assert.equal(login.statusCode,400,'Legacy sign-in still requires a code');
      const shared=await app.inject({method:'POST',url:'/v1/access/login',payload:{email:admin.email,password}});assert.equal(shared.statusCode,200,shared.body);assert.equal(shared.json().role,undefined);assert.equal(shared.json().token,undefined);assert.ok(shared.json().challengeToken);
    });
    await t.test('admin self password change needs the current password and preserves sign-in MFA',async()=>{
      const self=await account(),newPassword='NewAdmin2026';
      const before=(await pool.query('SELECT totp_secret FROM users WHERE id=$1',[self.id])).rows[0].totp_secret;
      assert.equal(newPassword.length,12);
      assert.equal((await app.inject({method:'POST',url:'/v1/auth/password',headers:self.headers,payload:{currentPassword:password,newPassword:'TooShort123'}})).statusCode,400);
      assert.equal((await app.inject({method:'POST',url:'/v1/auth/password',headers:self.headers,payload:{currentPassword:'wrong',newPassword}})).statusCode,401);
      assert.equal((await app.inject({method:'POST',url:'/v1/auth/password',headers:self.headers,payload:{currentPassword:password,newPassword}})).statusCode,200);
      assert.equal((await app.inject({url:'/v1/auth/me',headers:self.headers})).statusCode,401);
      assert.equal((await pool.query('SELECT totp_secret FROM users WHERE id=$1',[self.id])).rows[0].totp_secret,before);
      const staffSelf=await account('hotel_staff');
      assert.equal((await app.inject({method:'POST',url:'/v1/auth/password',headers:staffSelf.headers,payload:{currentPassword:password,newPassword}})).statusCode,401);
      const target=await account('hotel_staff'),resetAdmin=await account();
      assert.equal((await app.inject({method:'POST',url:`/v1/admin/staff/${target.id}/reset-credentials`,headers:resetAdmin.headers,payload:{adminPassword:password,newPassword:'NewStaff2026',resetTotp:false,note:'Synthetic shorter staff password update'}})).statusCode,200);
      assert.equal((await app.inject({url:'/v1/auth/me',headers:target.headers})).statusCode,401);
    });
    await t.test('revoked, expired and wrong-role sessions cannot use password-only admin operations',async()=>{
      const payload={hotelShareHalalas:0,status:'recorded',note:'Synthetic ledger check',adminPassword:password};
      assert.equal((await app.inject({method:'PATCH',url:`/v1/admin/settlements/${ledger}`,headers:staff.headers,payload})).statusCode,401);
      const actor=await account('hotel_staff');assert.equal((await app.inject({method:'PATCH',url:`/v1/admin/settlements/${ledger}`,headers:actor.headers,payload})).statusCode,403);
      await pool.query('UPDATE users SET is_active=false WHERE id=$1',[admin.id]);assert.equal((await call('PATCH',`/v1/admin/settlements/${ledger}`,payload)).statusCode,401);
      await pool.query('UPDATE users SET is_active=true WHERE id=$1',[admin.id]);await pool.query('UPDATE sessions SET expires_at=now()-interval \'1 minute\' WHERE user_id=$1',[admin.id]);assert.equal((await call('PATCH',`/v1/admin/settlements/${ledger}`,payload)).statusCode,401);
    });
  } finally {await app.close();await pool.end();}
});
