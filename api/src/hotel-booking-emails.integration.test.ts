import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomBytes, randomUUID } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { join } from 'node:path';
import { tmpdir } from 'node:os';
import sharp from 'sharp';
import { buildApp } from './app.js';
import { pool } from './db.js';
import { databaseUrl, isProduction } from './config.js';
import { tokenHash, hashPassword } from './security.js';
import { createHold } from './inventory.js';
import { createCheckout, mockCheckoutPayment } from './checkout.js';
import { deliverPendingEmails, queueBookingNotice, type DeliveryEmail } from './notifications.js';
import { bookingEmailEligible } from './hotel-booking-emails.js';
import { decideCancellation, requestCancellation } from './cancellations.js';

test('email-only hotel recipients, scoped confirmations, durable reminders, cancellation and revocation', async () => {
  assert.ok(!isProduction && /^\/raha_remaining_test_[a-f0-9]+$/.test(new URL(databaseUrl()).pathname), 'Dedicated disposable test database required');
  Object.assign(process.env, { EMAIL_OUTBOX_KEY: randomBytes(32).toString('hex'), BOOKING_ACCESS_SECRET: 'hotel-email-integration-private-secret-32-characters', DEV_BROWSER_MOCK: 'true' });
  const app = buildApp(), captured: DeliveryEmail[] = [];
  // Other serial suites may retain encrypted fixture mail with a different key.
  const old = (await pool.query<{id:string;available_at:Date}>("SELECT id,available_at FROM email_outbox WHERE state='pending'")).rows;
  const oldIds = old.map(r => r.id);
  await pool.query("UPDATE email_outbox SET available_at=now()+interval '30 days' WHERE id=ANY($1::uuid[])", [oldIds]);
  const password = 'test-admin-hotel-emails-password';
  async function user(role: 'admin' | 'hotel_staff') {
    const id = (await pool.query("INSERT INTO users(email,password_hash,totp_secret,role) VALUES($1,$2,'test-only',$3) RETURNING id", [`mail-${randomUUID()}@example.invalid`,await hashPassword(password),role])).rows[0].id as string;
    const token = randomBytes(32).toString('base64url');
    await pool.query("INSERT INTO sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 hour')",[id,tokenHash(token)]);
    return { id, headers: { authorization: `Bearer ${token}` } };
  }
  async function hotel() {
    const hotelId = (await pool.query("INSERT INTO hotels(slug,name_ar,name_en,name_tr,city,is_active,is_published) VALUES($1,'فندق بريد','Email hotel','E-posta oteli','madinah',true,true) RETURNING id",[`email-${randomUUID()}`])).rows[0].id as string;
    const room = (await pool.query("INSERT INTO room_types(hotel_id,name_ar,name_en,name_tr,max_guests,is_active) VALUES($1,'غرفة','Double','Çift',4,true) RETURNING id",[hotelId])).rows[0].id as string;
    return { hotelId, room };
  }
  const day = (n: number) => new Date(Date.now()+n*86400000+3*3600000).toISOString().slice(0,10);
  async function booking(room: string, n = 10) {
    await pool.query('INSERT INTO inventory_days(room_type_id,stay_date,allotment,price_halalas) VALUES($1,$2,100,10000) ON CONFLICT DO NOTHING',[room,day(n)]);
    const hold = await createHold({roomTypeId:room,checkIn:day(n),checkOut:day(n+1),rooms:1,guests:2,idempotencyKey:randomUUID()});
    const checkout = await createCheckout({holdId:hold.id,guestName:'Email Guest',guestEmail:'email-guest@example.invalid',guestPhone:'+966500000000',idempotencyKey:randomUUID()});
    const paid = await mockCheckoutPayment(checkout.id,checkout.clientToken);
    assert.ok(paid.bookingId);
    return {id:paid.bookingId!,token:paid.accessToken!,checkout};
  }
  try {
    const admin = await user('admin'), staff = await user('hotel_staff'), h1 = await hotel(), h2 = await hotel();
    const url = (id: string) => `/v1/admin/hotels/${id}/booking-emails`;
    const settings = {enabled:true,reminderEnabled:true,reminderHour:9,recipients:[
      {name:'Hotel Reception',email:'reception@example.invalid',language:'en'},
      {name:'Hotel Manager',email:'manager@example.invalid',language:'ar'},
    ]};
    assert.equal((await app.inject({url:url(h1.hotelId)})).statusCode,401);
    assert.equal((await app.inject({url:url(h1.hotelId),headers:staff.headers})).statusCode,403);
    assert.deepEqual((await app.inject({url:url(h1.hotelId),headers:admin.headers})).json(),{enabled:false,reminderEnabled:true,reminderHour:9,checkInLinksEnabled:false,recipients:[]});
    assert.equal((await app.inject({method:'PUT',url:url(h1.hotelId),headers:staff.headers,payload:settings})).statusCode,403);
    assert.equal((await app.inject({method:'PUT',url:url(h1.hotelId),headers:admin.headers,payload:{...settings,recipients:[]}})).statusCode,400);
    assert.equal((await app.inject({method:'PUT',url:url(h1.hotelId),headers:admin.headers,payload:{...settings,recipients:[settings.recipients[0],{...settings.recipients[0],email:'RECEPTION@example.invalid'}]}})).statusCode,400);
    const usersBefore = (await pool.query('SELECT count(*) FROM users')).rows[0].count;
    assert.equal((await app.inject({method:'PUT',url:url(h1.hotelId),headers:admin.headers,payload:settings})).statusCode,200);
    assert.equal((await pool.query('SELECT count(*) FROM users')).rows[0].count,usersBefore,'Adding email contacts must not grant login privileges');
    await app.inject({method:'PUT',url:url(h2.hotelId),headers:admin.headers,payload:{...settings,recipients:[{name:'Other hotel',email:'other-hotel@example.invalid',language:'tr'}]}});
    // Every hotel writer must wait for the cancellation/admin lock before
    // taking the hotel lock. Otherwise either action can be deadlocked.
    process.env.IMAGE_UPLOAD_DIR = await mkdtemp(join(tmpdir(),'raha-email-lock-test-'));
    const image = await sharp({create:{width:2,height:2,channels:3,background:'#196b51'}}).png().toBuffer();
    const writers = [
      {method:'PUT' as const,url:url(h1.hotelId),payload:settings,headers:admin.headers,expected:200},
      {method:'PATCH' as const,url:`/v1/admin/hotels/${h1.hotelId}`,payload:{nameEn:'Updated email hotel'},headers:admin.headers,expected:200},
      {method:'PUT' as const,url:`/v1/admin/hotels/${h1.hotelId}/content`,payload:{description:['وصف','Description','Açıklama'],amenities:[],photos:[]},headers:admin.headers,expected:200},
      {method:'POST' as const,url:`/v1/admin/hotels/${h1.hotelId}/images`,payload:image,headers:{...admin.headers,'content-type':'application/octet-stream'},expected:201},
    ];
    for (const {expected,...writer} of writers) {
      const lockingClient = await pool.connect();
      let concurrentSave: Promise<{ statusCode: number }> | undefined;
      try {
      await lockingClient.query('BEGIN');
      await lockingClient.query('SELECT id FROM users WHERE id=$1 FOR UPDATE',[admin.id]);
      const started = app.inject(writer);
      concurrentSave = started;
      let waiting = false;
      for (let attempt=0;attempt<50;attempt++) {
        const waiters = await pool.query("SELECT 1 FROM pg_stat_activity WHERE datname=current_database() AND wait_event_type='Lock' AND query LIKE '%FROM users%FOR KEY SHARE%'");
        if (waiters.rowCount) { waiting=true;break; }
        await new Promise(resolve=>setTimeout(resolve,10));
      }
      assert.ok(waiting,'Settings save should wait for the cancellation/admin lock');
      await lockingClient.query('SELECT id FROM hotels WHERE id=$1 FOR UPDATE NOWAIT',[h1.hotelId]);
      await lockingClient.query('COMMIT');
      const response = await started;
      assert.equal(response.statusCode,expected,`${writer.method} ${writer.url}: ${response.body}`);
      } finally {
      await lockingClient.query('ROLLBACK');lockingClient.release();
      if (concurrentSave) await concurrentSave;
      }
    }
    assert.equal((await app.inject({url:url(h1.hotelId),headers:admin.headers})).json().recipients.length,2);
    const paid = await booking(h1.room);
    await mockCheckoutPayment(paid.checkout.id,paid.checkout.clientToken);
    const queued = (await pool.query('SELECT kind,recipient,available_at,expires_at,encrypted_payload FROM email_outbox WHERE booking_id=$1',[paid.id])).rows;
    assert.equal(queued.filter(e => e.kind==='booking_confirmation').length,1);
    assert.equal(queued.filter(e => e.kind==='hotel_booking_confirmation').length,2);
    assert.equal(queued.filter(e => e.kind==='hotel_arrival_reminder').length,2);
    assert.ok(!queued.some(e => e.recipient==='other-hotel@example.invalid'));
    assert.ok(queued.every(e => !e.encrypted_payload.includes('Email Guest')));
    assert.ok(queued.filter(e => e.kind==='hotel_arrival_reminder').every(e => e.available_at > new Date() && e.expires_at > e.available_at));
    assert.equal((await deliverPendingEmails(async e => {captured.push(e);})).sent,3,'Only guest + hotel confirmations are due');
    const guest = captured.find(e => e.recipient==='email-guest@example.invalid')!;
    assert.ok(guest.text.includes('Double') && guest.text.includes('100.00') && guest.text.includes('2'));
    assert.ok(captured.find(e => e.recipient==='manager@example.invalid')!.subject.includes('تأكيد'));
    const tomorrow = await booking(h1.room,1);
    // Include a deterministic reminder fixture even when tests run after 23:00 Saudi.
    await pool.query(`INSERT INTO email_outbox(deduplication_key,kind,recipient,encrypted_payload,booking_id,notify_hotel_id,notify_recipient_id,available_at,expires_at)
      SELECT $1,'hotel_arrival_reminder',c.email,e.encrypted_payload,$2,c.hotel_id,c.id,now()-interval '1 second',now()+interval '1 hour'
      FROM hotel_booking_email_recipients c JOIN email_outbox e ON e.notify_recipient_id=c.id
      WHERE c.hotel_id=$3 AND c.email='reception@example.invalid' AND e.booking_id=$2 AND e.kind='hotel_booking_confirmation' LIMIT 1
      ON CONFLICT DO NOTHING`,[`reminder-fixture:${tomorrow.id}`,tomorrow.id,h1.hotelId]);
    const reminderId = (await pool.query("SELECT id FROM email_outbox WHERE deduplication_key=$1",[`reminder-fixture:${tomorrow.id}`])).rows[0].id as string;
    assert.equal(await bookingEmailEligible(pool,reminderId),true);
    await deliverPendingEmails(async e => {captured.push(e);});
    assert.ok(captured.some(e => e.id===reminderId));
    const sameDay = await booking(h1.room,0);
    assert.equal((await pool.query("SELECT id FROM email_outbox WHERE booking_id=$1 AND kind='hotel_arrival_reminder'",[sameDay.id])).rowCount,0);
    const cancel = await requestCancellation(paid.id,`Bearer ${paid.token}`,'Cancel this synthetic booking',randomUUID());
    await decideCancellation({requestId:cancel.id,adminId:admin.id,adminPassword:password,status:'approved',note:'Approved synthetic cancellation'});
    await deliverPendingEmails(async e => {captured.push(e);});
    assert.equal((await pool.query("SELECT id FROM email_outbox WHERE booking_id=$1 AND kind='hotel_booking_cancelled' AND state='sent'",[paid.id])).rowCount,2);
    await pool.query("UPDATE email_outbox SET available_at=now() WHERE booking_id=$1 AND kind='hotel_arrival_reminder'",[paid.id]);
    const before = captured.length;
    await deliverPendingEmails(async e => {captured.push(e);});
    assert.equal(captured.length,before,'Cancelled booking must not send scheduled arrival reminders');
    const rejected = (await pool.query("SELECT id FROM email_outbox WHERE booking_id=$1 AND kind='hotel_arrival_reminder' LIMIT 1",[paid.id])).rows[0].id as string;
    assert.equal((await app.inject({method:'POST',url:`/v1/admin/notifications/${rejected}/retry`,headers:admin.headers})).statusCode,409);
    const revoke = await booking(h1.room);
    await app.inject({method:'PUT',url:url(h1.hotelId),headers:admin.headers,payload:{...settings,recipients:[settings.recipients[0]]}});
    await deliverPendingEmails(async e => {captured.push(e);});
    assert.equal(captured.filter(e => e.text.includes(revoke.id) && e.recipient==='manager@example.invalid').length,0);
    const suppressed = (await pool.query("SELECT state,last_error_code,encrypted_payload FROM email_outbox WHERE booking_id=$1 AND recipient='manager@example.invalid'",[revoke.id])).rows;
    assert.ok(suppressed.every(e => e.state==='failed' && e.last_error_code==='SUPPRESSED' && e.encrypted_payload===null));
    await app.inject({method:'PUT',url:url(h1.hotelId),headers:admin.headers,payload:{...settings,enabled:false}});
    const disabled = await booking(h1.room);
    assert.equal((await pool.query('SELECT id FROM email_outbox WHERE booking_id=$1 AND notify_hotel_id IS NOT NULL',[disabled.id])).rowCount,0);
    assert.equal((await pool.query('SELECT id FROM email_outbox WHERE booking_id=$1',[disabled.id])).rowCount,1);
    assert.ok((await pool.query("SELECT id FROM audit_events WHERE action='hotel.booking_emails'")).rowCount);
    // Two workers must not both lease the same due message.
    await pool.query("UPDATE email_outbox SET available_at=now() WHERE state='pending' AND NOT(id=ANY($1::uuid[])) AND kind<>'hotel_arrival_reminder'",[oldIds]);
    const concurrent: string[]=[];
    await Promise.all([deliverPendingEmails(async e => {concurrent.push(e.id);}),deliverPendingEmails(async e => {concurrent.push(e.id);})]);
    assert.equal(concurrent.length,1,'The disabled hotel still has one customer confirmation to deliver');
    assert.equal(new Set(concurrent).size,concurrent.length);
    await queueBookingNotice(pool,disabled.id,'booking_confirmation');
    assert.equal((await pool.query("SELECT id FROM email_outbox WHERE booking_id=$1 AND kind='booking_confirmation'",[disabled.id])).rowCount,1);
  } finally {
    for (const row of old) await pool.query('UPDATE email_outbox SET available_at=$2 WHERE id=$1',[row.id,row.available_at]);
    await app.close(); await pool.end();
  }
});
