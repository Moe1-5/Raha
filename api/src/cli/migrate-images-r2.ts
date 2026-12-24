import { pool } from '../db.js';
import { migrateFilesystemImage } from '../image-storage-migration.js';

const args = process.argv.slice(2).filter(arg => arg !== '--');
const apply = args.includes('--apply');
if (args.some(arg => !['--apply', '--dry-run'].includes(arg)) || (apply && args.includes('--dry-run'))) {
  throw new Error('Use --dry-run (default) or --apply');
}
try {
  const images = await pool.query<{ id: string }>("SELECT id FROM hotel_images WHERE storage_provider='filesystem' ORDER BY created_at,id");
  let checked = 0, migrated = 0, skipped = 0;
  for (const image of images.rows) {
    const result = await migrateFilesystemImage(image.id, apply);
    if (result === 'checked') checked++; else if (result === 'migrated') migrated++; else skipped++;
  }
  process.stdout.write(`${apply ? 'Apply' : 'Dry run'} finished: ${checked} checked, ${migrated} migrated, ${skipped} skipped. Local files were retained.\n`);
} catch {
  process.stderr.write('Image migration stopped. Check local files, database access and R2 configuration. No local files were deleted; verified migrations can be resumed.\n');
  process.exitCode = 1;
} finally { await pool.end(); }
