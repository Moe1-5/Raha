import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID,randomBytes } from 'node:crypto';
import { mkdtemp } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { buildApp } from './app.js';
import { pool } from './db.js';
import { databaseUrl,isProduction } from './config.js';
import { tokenHash } from './security.js';
import { createHold,availability } from './inventory.js';
import { discountAmount } from './discounts.js';

test('discount pricing, concurrency, immutable payment snapshots and managed media publication',async t=>{
  assert.ok(!isProduction && /^\/raha_remaining_test_[a-f0-9]+$/.test(new URL(databaseUrl()).pathname),'Disposable test database required');
  process.env.IMAGE_UPLOAD_DIR=await mkdtemp(join(tmpdir(),'raha-discount-media-')); process.env.IMAGE_STORAGE_PROVIDER='filesystem';
  let app=buildApp();
  async function account(role:string){const id=(await pool.query("INSERT INTO users(email,password_hash,totp_secret,role) VALUES($1,'unused','unused',$2) RETURNING id",[`discount-${randomUUID()}@example.invalid`,role])).rows[0].id;const token=randomBytes(32).toString('base64url');await pool.query("INSERT INTO sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 hour')",[id,tokenHash(token)]);return {id,headers:{authorization:`Bearer ${token}`}};}
  const admin=await account('admin'),staff=await account('hotel_staff');
  async function fixture(){const hotel=(await pool.query("INSERT INTO hotels(slug,name_ar,name_en,name_tr,city,is_active,is_published) VALUES($1,'فندق','Hotel','Otel','makkah',true,true) RETURNING id",[`discount-${randomUUID()}`])).rows[0].id;const room=(await pool.query("INSERT INTO room_types(hotel_id,name_ar,name_en,name_tr,max_guests,is_active) VALUES($1,'غرفة','Room','Oda',4,true) RETURNING id",[hotel])).rows[0].id;const day=new Date(Date.now()+10*86400000).toISOString().slice(0,10),out=new Date(Date.now()+12*86400000).toISOString().slice(0,10);await pool.query("INSERT INTO inventory_days(room_type_id,stay_date,allotment,price_halalas) SELECT $1,d,20,10000 FROM generate_series($2::date,$3::date-1,interval '1 day') d",[room,day,out]);return {hotel,room,day,out};}
  type Fixture=Awaited<ReturnType<typeof fixture>>;
  const terms={kind:'percentage',value:20,startsAt:new Date(Date.now()-60000).toISOString(),endsAt:new Date(Date.now()+3600000).toISOString(),maxUses:20};
  async function code(extra:Record<string,unknown>={}){const response=await app.inject({method:'POST',url:'/v1/admin/discounts',headers:admin.headers,payload:{...terms,...extra}});assert.equal(response.statusCode,201,response.body);return response.json() as {id:string;code:string};}
  const hold=(f:Fixture,c?:string,key=randomUUID())=>createHold({roomTypeId:f.room,checkIn:f.day,checkOut:f.out,rooms:1,guests:2,discountCode:c,idempotencyKey:key});
  try {
    await t.test('optional flight, bus and offer publication is available and isolated in Arabic, English and Turkish',async()=>{
      const photo={src:'/assets/marketing/welcome.jpg',label:['صور تجريبية','Test artwork','Test görseli']};
      for(const slot of ['offers','travel-flight','travel-bus'])for(const language of ['ar','en','tr']) {
        const url=`/v1/admin/site-media/${slot}/${language}`;
        assert.equal((await app.inject({method:'PUT',url,payload:{photos:[photo]}})).statusCode,401);
        assert.equal((await app.inject({method:'PUT',url,headers:staff.headers,payload:{photos:[photo]}})).statusCode,403);
        const saved=await app.inject({method:'PUT',url,headers:admin.headers,payload:{photos:[photo]}});
        assert.equal(saved.statusCode,200,saved.body);assert.deepEqual(saved.json().photos,[photo]);
      }
      for(const [slot,language] of [['offers','en'],['travel-flight','ar'],['travel-bus','tr']]) {
        const hidden=await app.inject({method:'PUT',url:`/v1/admin/site-media/${slot}/${language}`,headers:admin.headers,payload:{photos:[]}});
        assert.equal(hidden.statusCode,200,hidden.body);
      }
      const response=await app.inject({url:'/v1/site-media'});assert.equal(response.statusCode,200,response.body);
      const entries=response.json().media;
      for(const slot of ['offers','travel-flight','travel-bus'])for(const language of ['ar','en','tr']) {
        const hidden=(slot==='offers'&&language==='en')||(slot==='travel-flight'&&language==='ar')||(slot==='travel-bus'&&language==='tr');
        assert.deepEqual(entries.find((e:{slot:string;language:string})=>e.slot===slot&&e.language===language).photos,hidden?[]:[photo]);
      }
    });
    await t.test('admin-only codes, canonical uniqueness and strict terms; no client-selected amounts',async()=>{
      assert.equal((await app.inject({url:'/v1/admin/discounts'})).statusCode,401);
      assert.equal((await app.inject({url:'/v1/admin/discounts',headers:staff.headers})).statusCode,403);
      for(const extra of [{value:91},{endsAt:terms.startsAt},{maxUses:0},{value:1.5},{totalHalalas:1}])assert.equal((await app.inject({method:'POST',url:'/v1/admin/discounts',headers:admin.headers,payload:{...terms,...extra}})).statusCode,400);
      const c=await code({code:' early_20 '});assert.equal(c.code,'EARLY_20');assert.match((await code()).code,/^RAHA-[A-F0-9]{12}$/);
      assert.equal((await app.inject({method:'POST',url:'/v1/admin/discounts',headers:admin.headers,payload:{...terms,code:'early_20'}})).statusCode,409);
      const f=await fixture();const tampered=await app.inject({method:'POST',url:'/v1/holds',headers:{'idempotency-key':randomUUID()},payload:{roomTypeId:f.room,checkIn:f.day,checkOut:f.out,rooms:1,guests:2,discountCode:c.code,totalHalalas:1}});assert.equal(tampered.statusCode,400);
      assert.equal(discountAmount(10001,'percentage',25,null),2500);assert.equal(discountAmount(20000,'percentage',20,2000),2000);assert.throws(()=>discountAmount(20000,'fixed',20000,null),/SAR 1/);
    });
    await t.test('percentage/cap, fixed amounts, minimum, hotel scope, schedule and deactivation',async()=>{
      const f=await fixture(),c=await code({maxDiscountHalalas:2500,hotelId:f.hotel,minimumHalalas:15000});const q=await availability(f.room,f.day,f.out,1,c.code);assert.equal(q.subtotalHalalas,20000);assert.equal(q.discountHalalas,2500);assert.equal(q.totalHalalas,17500);
      const fixed=await code({kind:'fixed',value:3000});assert.equal((await hold(f,fixed.code)).totalHalalas,17000);
      const other=await fixture();await assert.rejects(hold(other,c.code),/unavailable/);
      for(const extra of [{minimumHalalas:20001},{startsAt:new Date(Date.now()+600000).toISOString()},{startsAt:new Date(Date.now()-120000).toISOString(),endsAt:new Date(Date.now()-60000).toISOString()}]){const bad=await code(extra);await assert.rejects(hold(f,bad.code),/unavailable/);}
      assert.equal((await app.inject({method:'PATCH',url:`/v1/admin/discounts/${c.id}`,headers:admin.headers,payload:{isActive:false}})).statusCode,200);await assert.rejects(hold(f,c.code),/unavailable/);
    });
    await t.test('concurrent max-use reservation, expiry releases usage, replay cannot swap coupon',async()=>{
      const f=await fixture(),c=await code({maxUses:1});const attempts=await Promise.allSettled([hold(f,c.code),hold(f,c.code)]);assert.equal(attempts.filter(a=>a.status==='fulfilled').length,1);
      const success=attempts.find(a=>a.status==='fulfilled') as PromiseFulfilledResult<Awaited<ReturnType<typeof hold>>>;await pool.query("UPDATE booking_holds SET expires_at=now()-interval '1 minute' WHERE id=$1",[success.value.id]);
      const key=randomUUID(),reserved=await hold(f,c.code,key);assert.equal((await hold(f,c.code,key)).id,reserved.id);await assert.rejects(hold(f,undefined,key),/another request/);
      const listed=(await app.inject({url:'/v1/admin/discounts',headers:admin.headers})).json().discounts.find((d:{id:string})=>d.id===c.id);assert.equal(listed.reserved,1);assert.equal(listed.used,0);
    });
    await t.test('checkout and booking charge net total once, retain original nightly prices and consume coupon permanently',async()=>{
      const f=await fixture(),c=await code({maxUses:1}),h=await hold(f,c.code);
      await app.inject({method:'PATCH',url:`/v1/admin/discounts/${c.id}`,headers:admin.headers,payload:{isActive:false}});
      const checkout=await app.inject({method:'POST',url:'/v1/checkout-sessions',headers:{'idempotency-key':randomUUID()},payload:{holdId:h.id,guestName:'Discount Guest',guestEmail:`guest-${randomUUID()}@example.invalid`,guestPhone:'+966500000001'}});assert.equal(checkout.statusCode,201,checkout.body);assert.equal(checkout.json().amountHalalas,16000);assert.equal(checkout.json().discountHalalas,4000);
      const paid=await app.inject({method:'POST',url:`/v1/dev/checkout-sessions/${checkout.json().id}/complete`,headers:{'x-checkout-token':checkout.json().clientToken}});assert.equal(paid.statusCode,200,paid.body);assert.equal(paid.json().status,'confirmed');
      const repeat=await app.inject({method:'POST',url:`/v1/dev/checkout-sessions/${checkout.json().id}/complete`,headers:{'x-checkout-token':checkout.json().clientToken}});assert.equal(repeat.json().bookingId,paid.json().bookingId);
      const b=(await pool.query('SELECT subtotal_halalas,discount_halalas,total_halalas,discount_code FROM bookings WHERE id=$1',[paid.json().bookingId])).rows[0];assert.deepEqual(b,{subtotal_halalas:20000,discount_halalas:4000,total_halalas:16000,discount_code:c.code});
      assert.equal((await pool.query('SELECT gross_halalas FROM hotel_settlement_entries WHERE booking_id=$1',[paid.json().bookingId])).rows[0].gross_halalas,16000);
      assert.equal((await pool.query('SELECT sum(price_halalas)::int AS sum FROM booking_nights WHERE booking_id=$1',[paid.json().bookingId])).rows[0].sum,20000);
      await pool.query("UPDATE bookings SET status='cancelled' WHERE id=$1",[paid.json().bookingId]);await app.inject({method:'PATCH',url:`/v1/admin/discounts/${c.id}`,headers:admin.headers,payload:{isActive:true}});await assert.rejects(hold(f,c.code),/unavailable/);
    });
    await t.test('hero background is admin-only, single-image, localized, persistent and reversible to beige',async()=>{
      const image=await sharp({create:{width:32,height:24,channels:3,background:'#a18022'}}).png().toBuffer();
      const uploaded=await app.inject({method:'POST',url:'/v1/admin/site-images',headers:{...admin.headers,'content-type':'application/octet-stream'},payload:image});
      assert.equal(uploaded.statusCode,201,uploaded.body);
      const photo={src:uploaded.json().src,label:['خلفية','Background','Arka plan']};
      const save=(photos:unknown[],lang='ar')=>app.inject({method:'PUT',url:`/v1/admin/site-media/hero-background/${lang}`,headers:admin.headers,payload:{photos}});
      assert.equal((await app.inject({url:photo.src})).statusCode,404);
      assert.equal((await app.inject({method:'PUT',url:'/v1/admin/site-media/hero-background/ar',headers:staff.headers,payload:{photos:[photo]}})).statusCode,403);
      assert.equal((await app.inject({method:'PUT',url:'/v1/admin/site-media/hero-background/ar',payload:{photos:[photo]}})).statusCode,401);
      assert.equal((await save([photo,{...photo,src:'/assets/marketing/transport.jpg'}])).statusCode,400);
      assert.equal((await save([photo])).statusCode,200);
      assert.equal((await app.inject({url:photo.src})).statusCode,200);
      const entries=(await app.inject({url:'/v1/site-media'})).json().media;
      assert.deepEqual(entries.find((m:{slot:string;language:string})=>m.slot==='hero-background'&&m.language==='ar').photos,[photo]);
      assert.ok(!entries.some((m:{slot:string;language:string})=>m.slot==='hero-background'&&m.language==='en'));
      await app.close();app=buildApp();
      assert.equal((await app.inject({url:photo.src})).statusCode,200);
      assert.equal((await save([])).statusCode,200);
      assert.equal((await app.inject({url:photo.src})).statusCode,404);
      assert.equal((await app.inject({url:photo.src,headers:admin.headers})).statusCode,200);
      assert.ok((await app.inject({url:'/v1/admin/site-images',headers:admin.headers})).json().images.some((i:{src:string})=>i.src===photo.src));
    });
    await t.test('global drag/drop upload stays private until localized publication, safe replacement and restart persistence',async()=>{
      const image=await sharp({create:{width:32,height:24,channels:3,background:'#116b58'}}).png().toBuffer(),headers={...admin.headers,'content-type':'application/octet-stream'};
      assert.equal((await app.inject({method:'POST',url:'/v1/admin/site-images',headers:{...staff.headers,'content-type':'application/octet-stream'},payload:image})).statusCode,403);
      assert.equal((await app.inject({method:'POST',url:'/v1/admin/site-images',headers,payload:Buffer.from('<svg/>')})).statusCode,400);
      const uploaded=await app.inject({method:'POST',url:'/v1/admin/site-images',headers,payload:image});assert.equal(uploaded.statusCode,201,uploaded.body);const photo={src:uploaded.json().src,label:['صورة','Image','Resim']};assert.equal((await app.inject({url:photo.src})).statusCode,404);
      const save=(photos:unknown[],lang='ar',slot='hero')=>app.inject({method:'PUT',url:`/v1/admin/site-media/${slot}/${lang}`,headers:admin.headers,payload:{photos}});
      assert.equal((await save([photo])).statusCode,200);assert.equal((await app.inject({url:photo.src})).statusCode,200);assert.equal((await app.inject({url:'/v1/site-media'})).json().media.find((m:{slot:string})=>m.slot==='hero').photos[0].src,photo.src);
      const second={src:'/assets/production-posters/verta-ar.png',label:photo.label};
      assert.equal((await save([photo,second])).statusCode,200);
      assert.deepEqual((await app.inject({url:'/v1/site-media'})).json().media.find((m:{slot:string;language:string})=>m.slot==='hero'&&m.language==='ar').photos.map((p:{src:string})=>p.src),[photo.src,second.src]);
      assert.equal((await save([second,photo])).statusCode,200);
      assert.equal((await save([photo,photo])).statusCode,400);
      const many=Array.from({length:24},(_,i)=>({src:`/assets/test-slide-${i}.png`,label:photo.label}));
      assert.equal((await save(many,'tr')).statusCode,200);
      assert.equal((await save([...many,second],'tr')).statusCode,400);
      assert.equal((await save([photo,second],'tr','travel-flight')).statusCode,200);
      assert.equal((await save([photo,second],'tr','travel-bus')).statusCode,200);
      assert.equal((await save([photo,second],'ar','brand-raha')).statusCode,400);
      for(const slot of ['verta-card','rafahya-card'])assert.equal((await save([second],'ar',slot)).statusCode,200);
      assert.equal((await app.inject({method:'PUT',url:'/v1/admin/site-media/hero/ar',headers:staff.headers,payload:{photos:[photo,second]}})).statusCode,403);
      await save([],'tr','travel-flight');await save([],'tr','travel-bus');
      assert.equal((await save([photo],'en')).statusCode,200);
      assert.equal((await save([])).statusCode,200);assert.equal((await app.inject({url:photo.src})).statusCode,200);assert.equal((await save([],'en')).statusCode,200);assert.equal((await app.inject({url:photo.src})).statusCode,404);
      await save([photo]);await app.close();app=buildApp();assert.equal((await app.inject({url:photo.src})).statusCode,200);assert.equal((await app.inject({url:'/v1/admin/site-images',headers:admin.headers})).json().images[0].src,photo.src);
    });
    await t.test('room galleries enforce ownership and publication; inactive/removed photos cannot be fetched publicly',async()=>{
      const f=await fixture(),other=await fixture(),image=await sharp({create:{width:32,height:24,channels:3,background:'#ffaa22'}}).jpeg().toBuffer();const uploaded=await app.inject({method:'POST',url:`/v1/admin/hotels/${f.hotel}/images`,headers:{...admin.headers,'content-type':'application/octet-stream'},payload:image});assert.equal(uploaded.statusCode,201,uploaded.body);const photo={src:uploaded.json().src,label:['غرفة','Room','Oda']};
      const save=(room:string,photos:unknown[])=>app.inject({method:'PUT',url:`/v1/admin/room-types/${room}/photos`,headers:admin.headers,payload:{photos}});
      assert.equal((await save(other.room,[photo])).statusCode,400);assert.equal((await app.inject({method:'PUT',url:'/v1/admin/site-media/offers/ar',headers:admin.headers,payload:{photos:[photo]}})).statusCode,400);
      const global=(await app.inject({url:'/v1/admin/site-images',headers:admin.headers})).json().images[0];assert.equal((await save(f.room,[{...photo,src:global.src}])).statusCode,400);
      assert.equal((await save(f.room,[photo])).statusCode,200);assert.equal((await app.inject({url:photo.src})).statusCode,200);
      const hotel=(await app.inject({url:'/v1/hotels'})).json().hotels.find((h:{id:string})=>h.id===f.hotel);assert.equal(hotel.roomTypes[0].photos[0].src,photo.src);
      await pool.query('UPDATE room_types SET is_active=false WHERE id=$1',[f.room]);assert.equal((await app.inject({url:photo.src})).statusCode,404);await pool.query('UPDATE room_types SET is_active=true WHERE id=$1',[f.room]);
      await save(f.room,[]);assert.equal((await app.inject({url:photo.src})).statusCode,404);assert.equal((await app.inject({url:photo.src,headers:admin.headers})).statusCode,200);
    });
  } finally {await app.close();await pool.end();}
});
