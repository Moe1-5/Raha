import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID, createHash } from 'node:crypto';
import { mkdtemp, readdir, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { createServer } from 'node:http';
import { once } from 'node:events';
import { S3Client, PutObjectCommand, GetObjectCommand, HeadObjectCommand, DeleteObjectCommand } from '@aws-sdk/client-s3';
import { createFilesystemImageStorage, createR2ImageStorage, r2ImageLocation, imageByteLimit } from './image-storage.js';
import { ApiError } from './errors.js';
const config = { endpoint: `https://${'a'.repeat(32)}.r2.cloudflarestorage.com`, bucket: 'raha-images-test', prefix: 'raha/test',
  accessKeyId: 'b'.repeat(32), secretAccessKey: 'c'.repeat(64) };
const hash = (bytes: Buffer) => createHash('sha256').update(bytes).digest('hex');
function fakeClient(send: (command: unknown) => Promise<unknown>): S3Client { return { send } as unknown as S3Client; }
const unavailable = (error: unknown) => error instanceof ApiError && error.statusCode === 503 && !error.message.includes('SECRET');

test('filesystem storage remains persistent, exclusive and constrained to UUID filenames', async () => {
  const directory = await mkdtemp(join(tmpdir(), 'raha-storage-unit-'));
  try {
    const storage = createFilesystemImageStorage(directory), bytes = Buffer.from('normalized-image'), id = randomUUID();
    const image = await storage.write(id, bytes);
    assert.deepEqual(await createFilesystemImageStorage(directory).read(image), bytes);
    await assert.rejects(storage.write(id, Buffer.from('replacement')), { code: 'EEXIST' });
    assert.deepEqual(await storage.read(image), bytes);
    await assert.rejects(storage.write('../escape', bytes), /identifier/);
    await storage.remove(image); await storage.remove(image);
    assert.deepEqual(await readdir(directory), []);
  } finally { await rm(directory, { recursive: true, force: true }); }
});

test('R2 uploads are private create-once WebP objects, reads verify bytes and cleanup targets only the image', async () => {
  const bytes = Buffer.from('normalized-image'), commands: unknown[] = [];
  const storage = createR2ImageStorage(config, fakeClient(async command => {
    commands.push(command);
    if (command instanceof GetObjectCommand) return { Body: Readable.from([bytes]), ContentLength: bytes.length, Metadata: { sha256: hash(bytes) } };
    return {};
  }));
  const image = await storage.write(randomUUID(), bytes), put = commands[0] as PutObjectCommand;
  assert.equal(put.input.Bucket, config.bucket); assert.equal(put.input.IfNoneMatch, '*'); assert.equal(put.input.ACL, undefined);
  assert.equal(put.input.ContentType, 'image/webp'); assert.equal(put.input.CacheControl, 'no-store'); assert.equal(put.input.Metadata?.sha256, hash(bytes));
  assert.equal(put.input.ContentLength, bytes.length); assert.deepEqual(put.input.Body, bytes);
  assert.deepEqual(await storage.read(image), bytes);
  await storage.remove(image);
  assert.ok(commands[2] instanceof DeleteObjectCommand);
  assert.equal((commands[2] as DeleteObjectCommand).input.Key, image.objectKey);
  await assert.rejects(storage.read({ id: image.id, storageProvider: 'r2', objectKey: '../other.webp' }), /location/);
  assert.equal(commands.length, 3);
});

test('R2 distinguishes missing objects from permissions/bucket failures and suppresses remote error details', async () => {
  const image = r2ImageLocation(randomUUID(), config);
  for (const name of ['NoSuchKey', 'AccessDenied', 'NoSuchBucket', 'TimeoutError']) {
    const storage = createR2ImageStorage(config, fakeClient(async () => { throw Object.assign(new Error('SECRET-in-provider-error'), { name, $metadata: { httpStatusCode: name === 'AccessDenied' ? 403 : 404 } }); }));
    await assert.rejects(storage.read(image), name === 'NoSuchKey' ? { code: 'ENOENT' } : unavailable);
    await assert.rejects(storage.write(randomUUID(), Buffer.from('image')), unavailable);
  }
});

test('R2 rejects oversized, truncated and corrupt responses', async () => {
  const image = r2ImageLocation(randomUUID(), config), bytes = Buffer.from('image');
  for (const response of [
    { Body: Readable.from([bytes]), ContentLength: imageByteLimit + 1 },
    { Body: Readable.from([bytes]), ContentLength: bytes.length + 1 },
    { Body: Readable.from([bytes]), ContentLength: bytes.length, Metadata: { sha256: '0'.repeat(64) } },
    { Body: Readable.from([Buffer.alloc(imageByteLimit), bytes]), ContentLength: 2 },
    { Body: Readable.from([bytes]) },
  ]) await assert.rejects(createR2ImageStorage(config, fakeClient(async () => response)).read(image), unavailable);
});

test('an ambiguous R2 write is recovered only with the matching private write identity', async () => {
  const bytes = Buffer.from('image');
  for (const matches of [true, false]) {
    let writeId: string | undefined, deletes = 0;
    const storage = createR2ImageStorage(config, fakeClient(async command => {
      if (command instanceof PutObjectCommand) { writeId = command.input.Metadata?.['write-id']; throw new Error('connection lost'); }
      if (command instanceof HeadObjectCommand) return { ContentLength: bytes.length, Metadata: { sha256: hash(bytes), 'write-id': matches ? writeId : 'someone-else' } };
      if (command instanceof DeleteObjectCommand) deletes++;
      return {};
    }));
    if (matches) assert.equal((await storage.write(randomUUID(), bytes)).storageProvider, 'r2');
    else await assert.rejects(storage.write(randomUUID(), bytes), unavailable);
    assert.equal(deletes, 0);
  }
});

test('a stalled object body times out after headers instead of hanging the image endpoint', async t => {
  t.mock.timers.enable({ apis: ['setTimeout'] });
  const body = new Readable({ read() {} });
  const storage = createR2ImageStorage(config, fakeClient(async () => ({ Body: body, ContentLength: 5 })));
  const pending = storage.read(r2ImageLocation(randomUUID(), config));
  await Promise.resolve();
  t.mock.timers.tick(20_000);
  await assert.rejects(pending, unavailable);
  assert.equal(body.destroyed, true);
});

test('the installed AWS SDK signs and serializes PUT/GET/DELETE against an S3-compatible endpoint', async () => {
  const bytes = Buffer.from('s3-protocol-fixture'); let stored: Buffer | undefined, signatureSeen = false;
  const server = createServer(async (request, response) => {
    try {
      signatureSeen ||= request.headers.authorization?.startsWith('AWS4-HMAC-SHA256 ') === true;
      assert.ok(request.url?.startsWith('/raha-images-test/raha/test/'));
      if (request.method === 'PUT') {
        assert.equal(request.headers['if-none-match'], '*'); assert.equal(request.headers['content-type'], 'image/webp');
        const chunks: Buffer[] = []; for await (const chunk of request) chunks.push(Buffer.from(chunk)); stored = Buffer.concat(chunks);
        response.writeHead(200, { ETag: '"test-etag"' }); response.end();
      } else if (request.method === 'GET' && stored) {
        response.writeHead(200, { 'content-length': stored.length, 'content-type': 'image/webp', 'x-amz-meta-sha256': hash(stored) }); response.end(stored);
      } else if (request.method === 'DELETE') { stored = undefined; response.writeHead(204); response.end(); }
      else { response.writeHead(404, { 'content-type': 'application/xml' }); response.end('<Error><Code>NoSuchKey</Code><Message>Missing</Message></Error>'); }
    } catch { response.writeHead(500); response.end(); }
  });
  server.listen(0, '127.0.0.1'); await once(server, 'listening');
  const address = server.address(); assert.ok(address && typeof address !== 'string');
  const client = new S3Client({ endpoint: `http://127.0.0.1:${address.port}`, region: 'auto', forcePathStyle: true, maxAttempts: 1,
    credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
    requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED' });
  try {
    const storage = createR2ImageStorage(config, client), image = await storage.write(randomUUID(), bytes);
    assert.deepEqual(stored, bytes); assert.deepEqual(await storage.read(image), bytes); assert.ok(signatureSeen);
    await storage.remove(image); assert.equal(stored, undefined);
    await assert.rejects(storage.read(image), { code: 'ENOENT' });
  } finally { client.destroy(); server.closeAllConnections(); await new Promise<void>((resolve, reject) => server.close(error => error ? reject(error) : resolve())); }
});
