import sharp from 'sharp';
import { createHash, randomUUID } from 'node:crypto';
import { pool, transaction } from './db.js';
import { ApiError } from './errors.js';
import { audit } from './inventory.js';
import { imageUrl } from './hotel-image-urls.js';
import { imageByteLimit, storageForImage, type StoredImageLocation } from './image-storage.js';

export { imageByteLimit } from './image-storage.js';
let activeDecodes = 0;
export async function readHotelImage(image: StoredImageLocation) {
  return storageForImage(image.storageProvider).read(image);
}
export async function normalizeHotelImage(input: Buffer) {
  if (!input.length || input.length > imageByteLimit) throw new ApiError(400, 'Image must be no larger than 5 MB');
  if (activeDecodes >= 2) throw new ApiError(429,'Image processing is busy. Please try again shortly.');
  activeDecodes++;
  try {
    // Whitelist signatures before decoding: SVG, PDF, GIF and arbitrary files are not accepted.
    const jpeg = input[0] === 255 && input[1] === 216 && input[2] === 255;
    const png = input.subarray(0, 8).equals(Buffer.from([137,80,78,71,13,10,26,10]));
    const webp = input.toString('ascii',0,4) === 'RIFF' && input.toString('ascii',8,12) === 'WEBP';
    if (!jpeg && !png && !webp) throw new Error('Unsupported image');
    const pipeline = sharp(input, { limitInputPixels: 20_000_000, failOn: 'warning' });
    const metadata = await pipeline.metadata();
    if (!['jpeg','png','webp'].includes(metadata.format || '') || (metadata.pages || 1) > 1) throw new Error('Unsupported image');
    // Re-encode, auto-orient and strip metadata instead of serving the original upload.
    return await pipeline.timeout({seconds:10}).rotate().resize({ width: 2400, height: 2400, fit: 'inside', withoutEnlargement: true })
      .webp({ quality: 85 }).toBuffer({ resolveWithObject: true });
  } catch { throw new ApiError(400, 'Upload a valid non-animated JPEG, PNG or WebP image (up to 20 megapixels)'); }
  finally {activeDecodes--;}
}
export async function storeHotelImage(hotelId: string|null, actorId: string, input: Buffer) {
  const normalized = await normalizeHotelImage(input);
  if (normalized.data.length > imageByteLimit) throw new ApiError(400,'Image must be no larger than 5 MB');
  const hash = createHash('sha256').update(normalized.data).digest('hex');
  const storage = storageForImage();
  let written: StoredImageLocation | undefined;
  try {
    return await transaction(async client => {
      await client.query('SELECT id FROM users WHERE id=$1 FOR KEY SHARE',[actorId]);
      if(hotelId) {if (!(await client.query('SELECT id FROM hotels WHERE id=$1 FOR UPDATE',[hotelId])).rowCount) throw new ApiError(404,'Hotel not found');}
      else await client.query('SELECT pg_advisory_xact_lock(20020,1)');
      const existing = (await client.query('SELECT id,width,height,byte_size AS "byteSize" FROM hotel_images WHERE hotel_id IS NOT DISTINCT FROM $1 AND sha256=$2',[hotelId,hash])).rows[0];
      if (existing) return { ...existing, src: imageUrl(existing.id) };
      const count = (await client.query('SELECT count(*)::integer AS total FROM hotel_images WHERE hotel_id IS NOT DISTINCT FROM $1',[hotelId])).rows[0].total;
      if (count >= (hotelId?100:200)) throw new ApiError(409,hotelId?'This hotel has reached its 100-image storage limit':'The site image library has reached its 200-image storage limit');
      const id = randomUUID();
      written = await storage.write(id, normalized.data);
      await client.query('INSERT INTO hotel_images(id,hotel_id,uploaded_by,sha256,byte_size,width,height,storage_provider,object_key) VALUES($1,$2,$3,$4,$5,$6,$7,$8,$9)',
        [id,hotelId,actorId,hash,normalized.data.length,normalized.info.width,normalized.info.height,written.storageProvider,written.objectKey]);
      await audit(client,actorId,hotelId?'hotel.image_upload':'site.image_upload',hotelId?'hotel':'image',hotelId??id,{imageId:id,byteSize:normalized.data.length});
      return { id, src:imageUrl(id), byteSize:normalized.data.length,width:normalized.info.width,height:normalized.info.height };
    });
  } catch(error) {
    // COMMIT acknowledgement can be lost. Keep the object if its DB record
    // exists, or if the DB cannot establish whether the commit succeeded.
    if (written) {
      const image = written;
      try {
        const referenced = await pool.query('SELECT 1 FROM hotel_images WHERE id=$1', [image.id]);
        if (!referenced.rowCount) await storage.remove(image);
      } catch { /* Prefer a private orphan over deleting a committed image. */ }
    }
    throw error;
  }
}
