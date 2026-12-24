import { mkdir, open, readFile, unlink } from 'node:fs/promises';
import { join } from 'node:path';
import { Readable } from 'node:stream';
import { createHash, randomUUID } from 'node:crypto';
import { S3Client, PutObjectCommand, GetObjectCommand, DeleteObjectCommand, HeadObjectCommand } from '@aws-sdk/client-s3';
import { ApiError } from './errors.js';
import { filesystemImageDirectory, imageStorageProvider, r2ImageConfiguration, type R2ImageConfiguration } from './image-storage-config.js';

export const imageByteLimit = 5 * 1024 * 1024;
export type StoredImageLocation = { id: string; storageProvider: 'filesystem'; objectKey: null }
  | { id: string; storageProvider: 'r2'; objectKey: string };
export interface ImageStorage {
  write(id: string, bytes: Buffer): Promise<StoredImageLocation>;
  read(image: StoredImageLocation): Promise<Buffer>;
  remove(image: StoredImageLocation): Promise<void>;
}
const imageId = /^[a-f0-9]{8}-(?:[a-f0-9]{4}-){3}[a-f0-9]{12}$/;
function validId(id: string) { if (!imageId.test(id)) throw new Error('Invalid stored image identifier'); }
export const imageStorageUnavailable = () => new ApiError(503, 'Image storage is unavailable. Please try again.');
export const imageNotFound = () => Object.assign(new Error('Image not found'), { code: 'ENOENT' });
export function r2ImageLocation(id: string, config = r2ImageConfiguration()): StoredImageLocation {
  validId(id); return { id, storageProvider: 'r2', objectKey: `${config.prefix}/${id}.webp` };
}

export function createFilesystemImageStorage(directory: string): ImageStorage {
  const path = (image: { id: string }) => { validId(image.id); return join(directory, `${image.id}.webp`); };
  return {
    async write(id, bytes) {
      const image: StoredImageLocation = { id, storageProvider: 'filesystem', objectKey: null };
      await mkdir(directory, { recursive: true });
      const file = await open(path(image), 'wx', 0o640);
      try { await file.writeFile(bytes); }
      catch (error) { await file.close(); await unlink(path(image)).catch(() => {}); throw error; }
      await file.close(); return image;
    },
    async read(image) { return readFile(path(image)); },
    async remove(image) { await unlink(path(image)).catch(error => { if (error.code !== 'ENOENT') throw error; }); },
  };
}

export function createR2ImageStorage(config: R2ImageConfiguration, client = new S3Client({
  region: 'auto', endpoint: config.endpoint, forcePathStyle: true, maxAttempts: 2,
  credentials: { accessKeyId: config.accessKeyId, secretAccessKey: config.secretAccessKey },
  requestChecksumCalculation: 'WHEN_REQUIRED', responseChecksumValidation: 'WHEN_REQUIRED',
  requestHandler: { connectionTimeout: 5_000, requestTimeout: 20_000 },
})): ImageStorage {
  function key(image: StoredImageLocation): string {
    validId(image.id);
    if (image.storageProvider !== 'r2' || image.objectKey.length > 512
      || !image.objectKey.endsWith(`/${image.id}.webp`)
      || !image.objectKey.split('/').every(part => /^[a-zA-Z0-9_.-]+$/.test(part) && part !== '.' && part !== '..')) {
      throw new Error('Invalid R2 image location');
    }
    return image.objectKey;
  }
  return {
    async write(id, bytes) {
      validId(id);
      if (!bytes.length || bytes.length > imageByteLimit) throw new Error('Invalid stored image size');
      const image = r2ImageLocation(id, config);
      const sha256 = createHash('sha256').update(bytes).digest('hex'), writeId = randomUUID();
      try {
        await client.send(new PutObjectCommand({ Bucket: config.bucket, Key: key(image), Body: bytes, ContentLength: bytes.length,
          ContentType: 'image/webp', CacheControl: 'no-store', IfNoneMatch: '*', Metadata: { sha256, 'write-id': writeId } }));
      } catch {
        // A timeout or an SDK retry can hide a successful write. Only reconcile
        // our own write-id; never overwrite or clean up another writer's object.
        try {
          const found = await client.send(new HeadObjectCommand({ Bucket: config.bucket, Key: key(image) }));
          if (found.Metadata?.['write-id'] === writeId && found.Metadata?.sha256 === sha256 && found.ContentLength === bytes.length) return image;
        } catch { /* An unavailable store must never fall back to local disk. */ }
        throw imageStorageUnavailable();
      }
      return image;
    },
    async read(image) {
      const objectKey = key(image);
      try {
        const object = await client.send(new GetObjectCommand({ Bucket: config.bucket, Key: objectKey }));
        const body = object.Body;
        if (!(body instanceof Readable)) throw new Error('Invalid R2 response');
        if (!object.ContentLength || object.ContentLength > imageByteLimit) {
          if (body instanceof Readable) body.destroy();
          throw new Error('Invalid stored image size');
        }
        let size = 0; const chunks: Buffer[] = [];
        // The SDK may resolve once headers arrive. Bound body streaming too,
        // so a stalled object read cannot hold an API request indefinitely.
        const readTimeout = setTimeout(() => body.destroy(new Error('R2 image read timed out')), 20_000);
        try {
          for await (const chunk of body) {
            const bytes = Buffer.from(chunk); size += bytes.length;
            if (size > imageByteLimit) { body.destroy(); throw new Error('Invalid stored image size'); }
            chunks.push(bytes);
          }
        } finally { clearTimeout(readTimeout); }
        if (size !== object.ContentLength) throw new Error('Incomplete R2 image');
        const bytes = Buffer.concat(chunks);
        if (object.Metadata?.sha256 && createHash('sha256').update(bytes).digest('hex') !== object.Metadata.sha256) throw new Error('Image integrity check failed');
        return bytes;
      } catch (error) {
        // NoSuchBucket/AccessDenied/configuration failures are not missing images.
        if ((error as { name?: string })?.name === 'NoSuchKey') throw imageNotFound();
        throw imageStorageUnavailable();
      }
    },
    async remove(image) {
      try { await client.send(new DeleteObjectCommand({ Bucket: config.bucket, Key: key(image) })); }
      catch { throw imageStorageUnavailable(); }
    },
  };
}

let cached: { fingerprint: string; storage: ImageStorage } | undefined;
export function r2ImageStorage(): ImageStorage {
  const config = r2ImageConfiguration();
  const fingerprint = JSON.stringify(config); // Memory only; never log credentials.
  if (!cached || cached.fingerprint !== fingerprint) cached = { fingerprint, storage: createR2ImageStorage(config) };
  return cached.storage;
}
export function storageForImage(provider = imageStorageProvider()): ImageStorage {
  return provider === 'r2' ? r2ImageStorage() : createFilesystemImageStorage(filesystemImageDirectory());
}
