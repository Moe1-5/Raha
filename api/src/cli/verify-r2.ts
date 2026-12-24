import '../config.js';
import { randomUUID, createHash } from 'node:crypto';
import sharp from 'sharp';
import { r2ImageStorage, type StoredImageLocation } from '../image-storage.js';

// No database required. Creates, verifies and deletes only this probe's UUID key.
let image: StoredImageLocation | undefined;
try {
  const storage = r2ImageStorage();
  const bytes = await sharp({ create: { width: 2, height: 2, channels: 3, background: '#115456' } }).webp().toBuffer();
  image = await storage.write(randomUUID(), bytes);
  const remote = await storage.read(image);
  if (createHash('sha256').update(remote).digest('hex') !== createHash('sha256').update(bytes).digest('hex')) throw new Error('Verification mismatch');
  await storage.remove(image); image = undefined;
  console.log('R2 write, read, checksum verification and probe deletion passed. No existing images were changed.');
} catch {
  if (image) await r2ImageStorage().remove(image).catch(() => {});
  console.error('R2 verification failed. Check endpoint, bucket and Object Read & Write credentials. Secret values are not printed.');
  process.exitCode = 1;
}
