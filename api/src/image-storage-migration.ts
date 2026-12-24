import { createHash } from 'node:crypto';
import { transaction } from './db.js';
import { r2ImageLocation, r2ImageStorage, storageForImage, type StoredImageLocation } from './image-storage.js';

export async function migrateFilesystemImage(id: string, apply: boolean): Promise<'checked' | 'migrated' | 'skipped'> {
  return transaction(async client => {
    const image = (await client.query<StoredImageLocation & { sha256: string; byteSize: number }>(
      `SELECT id,storage_provider AS "storageProvider",object_key AS "objectKey",sha256,byte_size AS "byteSize"
       FROM hotel_images WHERE id=$1 FOR UPDATE`, [id])).rows[0];
    if (!image || image.storageProvider !== 'filesystem') return 'skipped';
    const bytes = await storageForImage('filesystem').read(image);
    if (bytes.length !== image.byteSize || createHash('sha256').update(bytes).digest('hex') !== image.sha256) {
      throw new Error('Local image does not match its database checksum; migration stopped');
    }
    if (!apply) return 'checked';
    const storage = r2ImageStorage();
    let location = r2ImageLocation(id), remote: Buffer;
    try { remote = await storage.read(location); }
    catch (error) {
      if ((error as NodeJS.ErrnoException).code !== 'ENOENT') throw error;
      location = await storage.write(id, bytes);
      remote = await storage.read(location);
    }
    if (remote.length !== image.byteSize || createHash('sha256').update(remote).digest('hex') !== image.sha256) {
      throw new Error('R2 image verification failed; local image remains authoritative');
    }
    await client.query("UPDATE hotel_images SET storage_provider='r2',object_key=$2 WHERE id=$1", [id, location.objectKey]);
    // Retain local files and any verified R2 copy after a failed/uncertain commit.
    // A repeat run can verify and adopt that copy without overwriting anything.
    return 'migrated';
  });
}
