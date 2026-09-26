import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pool, transaction } from '../db.js';

try {
  await pool.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    filename text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const directory = join(process.cwd(), 'migrations');
  for (const filename of (await readdir(directory)).filter((name) => /^\d+_[\w-]+\.sql$/.test(name)).sort()) {
    const applied = await pool.query('SELECT 1 FROM schema_migrations WHERE filename=$1', [filename]);
    if (applied.rowCount) continue;
    const sql = await readFile(join(directory, filename), 'utf8');
    await transaction(async (client) => {
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [filename]);
    });
    process.stdout.write(`Applied ${filename}\n`);
  }
} finally {
  await pool.end();
}
