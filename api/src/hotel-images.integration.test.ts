import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { mkdtemp, readdir } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import sharp from 'sharp';
import { buildApp } from './app.js';
import { pool } from './db.js';
import { databaseUrl, isProduction } from './config.js';
import { tokenHash } from './security.js';

test('hotel uploads are validated, isolated, persistent and published only through the saved gallery',async t=>{
  assert.ok(!isProduction && /^\/raha_remaining_test_[a-f0-9]+$/.test(new URL(databaseUrl()).pathname),'Disposable remaining-work database required');
  const directory=await mkdtemp(join(tmpdir(),'raha-upload-test-')); process.env.IMAGE_UPLOAD_DIR=directory; process.env.IMAGE_STORAGE_PROVIDER='filesystem';
  let app=buildApp();
  async function account(role:string) {
    const id=(await pool.query("INSERT INTO users(email,password_hash,totp_secret,role) VALUES($1,'unused','unused',$2) RETURNING id",[`image-${randomUUID()}@example.invalid`,role])).rows[0].id;
    const token=randomBytes(32).toString('base64url');
    await pool.query("INSERT INTO sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 hour')",[id,tokenHash(token)]);
    return {id,headers:{authorization:`Bearer ${token}`}};
  }
  const admin=await account('admin'),staff=await account('hotel_staff');
  async function hotel() {return (await pool.query("INSERT INTO hotels(slug,name_ar,name_en,name_tr,city) VALUES($1,'فندق','Hotel','Otel','makkah') RETURNING id",[`image-${randomUUID()}`])).rows[0].id;}
  const hotelId=await hotel(),otherHotel=await hotel(),url=`/v1/admin/hotels/${hotelId}/images`;
  const input=await sharp({create:{width:32,height:24,channels:3,background:'#116b58'}}).jpeg().withMetadata().toBuffer();
  const headers={...admin.headers,'content-type':'application/octet-stream'};
  let src:string,id:string;
  try {
    await t.test('rejects public/staff uploads, oversized files, SVG, fake signatures, animated and decompression-heavy files',async()=>{
      assert.equal((await app.inject({method:'POST',url,headers:{'content-type':'application/octet-stream'},payload:input})).statusCode,401);
      assert.equal((await app.inject({method:'POST',url,headers:{...staff.headers,'content-type':'application/octet-stream'},payload:input})).statusCode,403);
      assert.equal((await app.inject({method:'POST',url,headers,payload:Buffer.alloc(5*1024*1024+1)})).statusCode,413);
      for (const data of [Buffer.from('<svg xmlns="http://www.w3.org/2000/svg"/>'),Buffer.from([255,216,255,0,0]),Buffer.alloc(0)]) {
        assert.equal((await app.inject({method:'POST',url,headers,payload:data})).statusCode,400);
      }
      const huge=await sharp({create:{width:5000,height:5000,channels:3,background:'#ffffff'}}).png().toBuffer();
      assert.equal((await app.inject({method:'POST',url,headers,payload:huge})).statusCode,400);
      const frames=Buffer.alloc(20*40*3);frames.fill(255,0,20*20*3);
      const animated=await sharp(frames,{raw:{width:20,height:40,channels:3,pageHeight:20}}).webp({delay:[100,100],loop:0}).toBuffer();
      assert.equal((await sharp(animated).metadata()).pages,2,'Fixture must contain two distinct frames');
      assert.equal((await app.inject({method:'POST',url,headers,payload:animated})).statusCode,400);
      assert.equal((await readdir(directory)).length,0);
    });
    await t.test('normalizes to WebP without EXIF, deduplicates, lists images and hides drafts',async()=>{
      const upload=await app.inject({method:'POST',url,headers,payload:input});assert.equal(upload.statusCode,201,upload.body);
      ({src,id}=upload.json());assert.equal(upload.json().width,32);assert.equal(upload.json().height,24);
      const again=await app.inject({method:'POST',url,headers,payload:input});assert.equal(again.json().src,src);assert.equal((await readdir(directory)).length,1);
      assert.equal((await app.inject({url:src})).statusCode,404);
      assert.equal((await app.inject({url:src,headers:staff.headers})).statusCode,403);
      const preview=await app.inject({url:src,headers:admin.headers});assert.equal(preview.statusCode,200);assert.equal(preview.headers['content-type'],'image/webp');assert.equal(preview.headers['cache-control'],'no-store');assert.equal(preview.headers['x-content-type-options'],'nosniff');
      const metadata=await sharp(preview.rawPayload).metadata();assert.equal(metadata.format,'webp');assert.equal(metadata.exif,undefined);
      assert.equal((await app.inject({url})).statusCode,401);
      assert.equal((await app.inject({url,headers:staff.headers})).statusCode,403);
      assert.equal((await app.inject({url,headers:admin.headers})).json().images[0].src,src);
      assert.equal((await pool.query("SELECT count(*) FROM audit_events WHERE action='hotel.image_upload' AND target_id=$1",[hotelId])).rows[0].count,'1');
    });
    await t.test('gallery enforces ownership and publication, app restart preserves file bytes',async()=>{
      const content={description:['','',''],amenities:[],photos:[{src,label:['غرفة','Room','Oda']}]};
      const save=(hotel:string)=>app.inject({method:'PUT',url:`/v1/admin/hotels/${hotel}/content`,headers:admin.headers,payload:content});
      assert.equal((await save(otherHotel)).statusCode,400);
      const unknown=await app.inject({method:'PUT',url:`/v1/admin/hotels/${hotelId}/content`,headers:admin.headers,payload:{...content,photos:[{...content.photos[0],src:`/v1/hotel-images/${randomUUID()}`}]}});assert.equal(unknown.statusCode,400);
      assert.equal((await save(hotelId)).statusCode,200);assert.equal((await app.inject({url:src})).statusCode,404);
      await pool.query('UPDATE hotels SET is_published=true WHERE id=$1',[hotelId]);assert.equal((await app.inject({url:src})).statusCode,200);
      await app.close();app=buildApp();assert.equal((await app.inject({url:src})).statusCode,200);
      await pool.query('UPDATE hotels SET is_published=false WHERE id=$1',[hotelId]);assert.equal((await app.inject({url:src})).statusCode,404);
      await pool.query("UPDATE hotels SET is_published=true,content=jsonb_set(content,'{photos}','[]') WHERE id=$1",[hotelId]);assert.equal((await app.inject({url:src})).statusCode,404);
      assert.equal((await app.inject({url:src,headers:admin.headers})).statusCode,200);
      assert.equal((await readdir(directory))[0],`${id}.webp`);
    });
    await t.test('per-hotel quota, upload rate limit, revoked sessions and unknown hotels are enforced',async()=>{
      const unknown=await app.inject({method:'POST',url:`/v1/admin/hotels/${randomUUID()}/images`,headers,payload:input});assert.equal(unknown.statusCode,404);
      await pool.query(`INSERT INTO hotel_images(id,hotel_id,uploaded_by,sha256,byte_size,width,height) SELECT gen_random_uuid(),$1,$2,lpad(to_hex(n),64,'0'),1,1,1 FROM generate_series(1,99) n`,[hotelId,admin.id]);
      const different=await sharp({create:{width:24,height:24,channels:3,background:'#ddaa22'}}).png().toBuffer();
      assert.equal((await app.inject({method:'POST',url,headers,payload:different})).statusCode,409);
      assert.equal((await readdir(directory)).length,1);
      await pool.query("UPDATE public_rate_limits SET attempts=40 WHERE scope='hotel_image_upload'");
      const limited=await app.inject({method:'POST',url,headers,payload:input});assert.equal(limited.statusCode,429);assert.ok(Number(limited.headers['retry-after'])>0);
      await pool.query('DELETE FROM sessions WHERE user_id=$1',[admin.id]);assert.equal((await app.inject({method:'POST',url,headers,payload:input})).statusCode,401);
      assert.equal((await app.inject({url:src,headers:admin.headers})).statusCode,401);
    });
  } finally { await app.close(); await pool.end(); }
});
