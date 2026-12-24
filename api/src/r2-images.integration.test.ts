import { test, mock } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, randomBytes } from 'node:crypto';
import { mkdtemp, readdir, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join, dirname, basename, resolve } from 'node:path';
import { Readable } from 'node:stream';
import sharp from 'sharp';
import { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { buildApp } from './app.js';
import { pool } from './db.js';
import { databaseUrl, isProduction } from './config.js';
import { tokenHash } from './security.js';
import { migrateFilesystemImage } from './image-storage-migration.js';

test('R2 image uploads, publication, rollback and resumable migration preserve application access rules', async t => {
  assert.ok(!isProduction && /^\/raha_remaining_test_[a-f0-9]+$/.test(new URL(databaseUrl()).pathname), 'Disposable test database required');
  const before = { ...process.env }, directory = await mkdtemp(join(tmpdir(), 'raha-r2-integration-'));
  Object.assign(process.env, { IMAGE_STORAGE_PROVIDER: 'filesystem', IMAGE_UPLOAD_DIR: directory,
    R2_ENDPOINT: `https://${'a'.repeat(32)}.r2.cloudflarestorage.com`, R2_BUCKET: 'raha-test-private',
    R2_ACCESS_KEY_ID: 'b'.repeat(32), R2_SECRET_ACCESS_KEY: 'c'.repeat(64), R2_IMAGE_PREFIX: 'raha/test' });
  const objects = new Map<string, { bytes: Buffer; metadata: Record<string,string> }>();
  const calls: { method: string; key: string }[] = []; let unavailable = false;
  const missing = () => Object.assign(new Error('missing'), { name: 'NoSuchKey', $metadata: { httpStatusCode: 404 } });
  const send = mock.method(S3Client.prototype, 'send', async (command: unknown) => {
    if (unavailable) throw Object.assign(new Error('SECRET-provider-error'), { name: 'AccessDenied', $metadata: { httpStatusCode: 403 } });
    if (command instanceof PutObjectCommand) {
      const input = command.input; assert.equal(input.Bucket, 'raha-test-private'); assert.equal(input.ACL, undefined); assert.equal(input.IfNoneMatch, '*');
      const key = input.Key!; calls.push({ method: 'PUT', key });
      if (objects.has(key)) throw Object.assign(new Error('exists'), { name: 'PreconditionFailed', $metadata: { httpStatusCode: 412 } });
      objects.set(key, { bytes: Buffer.from(input.Body as Buffer), metadata: input.Metadata! }); return {} as never;
    }
    if (command instanceof GetObjectCommand || command instanceof HeadObjectCommand) {
      const key = command.input.Key!, object = objects.get(key); calls.push({ method: command instanceof GetObjectCommand ? 'GET' : 'HEAD', key });
      if (!object) throw missing();
      return { ContentLength: object.bytes.length, Metadata: object.metadata,
        ...(command instanceof GetObjectCommand ? { Body: Readable.from([object.bytes]) } : {}) } as never;
    }
    if (command instanceof DeleteObjectCommand) { const key = command.input.Key!; calls.push({ method: 'DELETE', key }); objects.delete(key); return {} as never; }
    throw new Error('Unexpected S3 command');
  });
  let app = buildApp();
  async function account(role: string) {
    const id = (await pool.query("INSERT INTO users(email,password_hash,totp_secret,role) VALUES($1,'unused','unused',$2) RETURNING id", [`r2-${randomUUID()}@example.invalid`,role])).rows[0].id;
    const token = randomBytes(32).toString('base64url');
    await pool.query("INSERT INTO sessions(user_id,token_hash,expires_at) VALUES($1,$2,now()+interval '1 hour')", [id,tokenHash(token)]);
    return { id, headers: { authorization: `Bearer ${token}` } };
  }
  const admin = await account('admin'), staff = await account('hotel_staff');
  const hotel = (await pool.query("INSERT INTO hotels(slug,name_ar,name_en,name_tr,city) VALUES($1,'فندق','Hotel','Otel','makkah') RETURNING id",[`r2-${randomUUID()}`])).rows[0].id;
  const headers = { ...admin.headers, 'content-type': 'application/octet-stream' }, url = `/v1/admin/hotels/${hotel}/images`;
  const photo = (color: string, width = 32) => sharp({ create: { width, height: 24, channels: 3, background: color } }).jpeg().withMetadata().toBuffer();
  const upload = async (input: Buffer) => { const response = await app.inject({ method: 'POST', url, headers, payload: input }); assert.equal(response.statusCode,201,response.body); return response.json() as { id: string; src: string }; };
  let local: { id: string; src: string }, remote: { id: string; src: string };
  const photos = (src: string) => [{ src, label: ['غرفة','Room','Oda'] }];
  try {
    await t.test('old files remain readable when new uploads switch to R2', async () => {
      local = await upload(await photo('#aa5511')); assert.equal((await readdir(directory)).length,1);
      process.env.IMAGE_STORAGE_PROVIDER = 'r2';
      remote = await upload(await photo('#115456'));
      assert.equal((await readdir(directory)).length,1); assert.equal(objects.size,1);
      const row = (await pool.query('SELECT storage_provider,object_key FROM hotel_images WHERE id=$1',[remote.id])).rows[0];
      assert.equal(row.storage_provider,'r2'); assert.equal(row.object_key,`raha/test/${remote.id}.webp`);
      for (const image of [local,remote]) assert.equal((await app.inject({ url:image.src,headers:admin.headers })).statusCode,200);
      const repeated = await upload(await photo('#aa5511')); assert.equal(repeated.id,local.id); assert.equal(objects.size,1);
    });
    await t.test('R2 drafts stay private, normalization strips EXIF, and unpublishing immediately hides the image', async () => {
      const beforeReads = calls.length;
      assert.equal((await app.inject(remote.src)).statusCode,404); assert.equal(calls.length,beforeReads);
      assert.equal((await app.inject({ url:remote.src,headers:staff.headers })).statusCode,403);
      const preview = await app.inject({ url:remote.src,headers:admin.headers });
      assert.equal(preview.headers['cache-control'],'no-store'); assert.equal(preview.headers['content-type'],'image/webp');
      const metadata = await sharp(preview.rawPayload).metadata(); assert.equal(metadata.format,'webp'); assert.equal(metadata.exif,undefined);
      await pool.query("UPDATE hotels SET is_published=true,content=$2 WHERE id=$1",[hotel,JSON.stringify({ description:['','',''],amenities:[],photos:photos(remote.src) })]);
      assert.equal((await app.inject(remote.src)).statusCode,200);
      process.env.R2_IMAGE_PREFIX = 'another-prefix'; assert.equal((await app.inject(remote.src)).statusCode,200); process.env.R2_IMAGE_PREFIX = 'raha/test';
      await app.close(); app=buildApp(); assert.equal((await app.inject(remote.src)).statusCode,200);
      await pool.query('UPDATE hotels SET is_published=false WHERE id=$1',[hotel]); assert.equal((await app.inject(remote.src)).statusCode,404);
      await pool.query('UPDATE hotels SET is_published=true WHERE id=$1',[hotel]);
    });
    await t.test('site images and offers use R2 and retain publish/remove access control', async () => {
      const response = await app.inject({ method:'POST',url:'/v1/admin/site-images',headers,payload:await photo('#447799') });
      assert.equal(response.statusCode,201,response.body); const site=response.json();
      assert.equal((await app.inject(site.src)).statusCode,404);
      const publish = (list: unknown[]) => app.inject({ method:'PUT',url:'/v1/admin/site-media/offers/ar',headers:admin.headers,payload:{ photos:list } });
      assert.equal((await publish(photos(site.src))).statusCode,200); assert.equal((await app.inject(site.src)).statusCode,200);
      assert.equal((await publish([])).statusCode,200); assert.equal((await app.inject(site.src)).statusCode,404);
      assert.equal((await app.inject({ url:site.src,headers:admin.headers })).statusCode,200);
    });
    await t.test('concurrent duplicate uploads produce one object and database image', async () => {
      const input=await photo('#aa1199'), previous=objects.size;
      const [first,second] = await Promise.all([upload(input),upload(input)]);
      assert.equal(first.id,second.id); assert.equal(objects.size,previous+1);
    });
    await t.test('failed database save cleans up only its new object', async () => {
      await pool.query('ALTER TABLE hotel_images ADD CONSTRAINT r2_test_save_failure CHECK (width<>42)');
      try {
        const previous=objects.size, rows=(await pool.query('SELECT count(*) FROM hotel_images')).rows[0].count;
        const response=await app.inject({ method:'POST',url,headers,payload:await photo('#bb2277',42) });
        assert.equal(response.statusCode,500); assert.equal(objects.size,previous);
        assert.equal((await pool.query('SELECT count(*) FROM hotel_images')).rows[0].count,rows);
        assert.ok(calls.at(-1)?.method==='DELETE');
      } finally { await pool.query('ALTER TABLE hotel_images DROP CONSTRAINT r2_test_save_failure'); }
    });
    await t.test('unavailable R2 is a sanitized 503, creates no DB record, and never falls back to local files', async () => {
      const count=(await pool.query('SELECT count(*) FROM hotel_images')).rows[0].count, files=(await readdir(directory)).length;
      unavailable=true;
      try {
        for (const response of [await app.inject({ method:'POST',url,headers,payload:await photo('#554411') }),await app.inject(remote.src)]) {
          assert.equal(response.statusCode,503,response.body); assert.ok(!response.body.includes('SECRET'));
        }
      } finally { unavailable=false; }
      assert.equal((await pool.query('SELECT count(*) FROM hotel_images')).rows[0].count,count); assert.equal((await readdir(directory)).length,files);
    });
    await t.test('migration dry run makes no cloud writes; verified migration preserves URLs and source files', async () => {
      const callCount=calls.length; assert.equal(await migrateFilesystemImage(local.id,false),'checked'); assert.equal(calls.length,callCount);
      const original=await readFile(join(directory,`${local.id}.webp`));
      assert.equal(await migrateFilesystemImage(local.id,true),'migrated');
      assert.deepEqual(await readFile(join(directory,`${local.id}.webp`)),original);
      assert.deepEqual((await app.inject({ url:local.src,headers:admin.headers })).rawPayload,original);
      const callsAfter=calls.length; assert.equal(await migrateFilesystemImage(local.id,true),'skipped'); assert.equal(calls.length,callsAfter);
    });
    await t.test('migration resumes after a DB failure by verifying the existing cloud copy without overwriting it', async () => {
      process.env.IMAGE_STORAGE_PROVIDER='filesystem'; const image=await upload(await photo('#445522',40)); process.env.IMAGE_STORAGE_PROVIDER='r2';
      await pool.query(`ALTER TABLE hotel_images ADD CONSTRAINT r2_test_migration_failure CHECK (id<>'${image.id}' OR storage_provider='filesystem')`);
      try { await assert.rejects(migrateFilesystemImage(image.id,true)); }
      finally { await pool.query('ALTER TABLE hotel_images DROP CONSTRAINT r2_test_migration_failure'); }
      assert.ok(objects.has(`raha/test/${image.id}.webp`));
      const puts=calls.filter(call=>call.method==='PUT').length;
      assert.equal(await migrateFilesystemImage(image.id,true),'migrated'); assert.equal(calls.filter(call=>call.method==='PUT').length,puts);
    });
    await t.test('corrupt local source stops migration before any cloud access', async () => {
      process.env.IMAGE_STORAGE_PROVIDER='filesystem'; const image=await upload(await photo('#223344',36)); process.env.IMAGE_STORAGE_PROVIDER='r2';
      await writeFile(join(directory,`${image.id}.webp`),Buffer.from('corrupt fixture'));
      const callCount=calls.length;
      await assert.rejects(migrateFilesystemImage(image.id,true),/checksum/); assert.equal(calls.length,callCount);
      assert.equal((await pool.query('SELECT storage_provider FROM hotel_images WHERE id=$1',[image.id])).rows[0].storage_provider,'filesystem');
    });
  } finally {
    await app.close(); await pool.end(); send.mock.restore();
    for (const key of Object.keys(process.env)) if (!(key in before)) delete process.env[key]; Object.assign(process.env,before);
    assert.equal(resolve(dirname(directory)),resolve(tmpdir())); assert.ok(basename(directory).startsWith('raha-r2-integration-'));
    await rm(directory,{ recursive:true,force:true });
  }
});
