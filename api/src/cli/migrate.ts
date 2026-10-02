import { readdir, readFile } from 'node:fs/promises';
import { join } from 'node:path';
import { pool } from '../db.js';

const client = await pool.connect();
try {
  // The same connection owns the advisory lock and each migration. Concurrent
  // release jobs must not both observe and apply the same pending migration.
  await client.query("SELECT pg_advisory_lock(hashtextextended(current_schema() || ':raha:migrations',0))");
  await client.query(`CREATE TABLE IF NOT EXISTS schema_migrations (
    filename text PRIMARY KEY, applied_at timestamptz NOT NULL DEFAULT now())`);
  const directory = join(process.cwd(), 'migrations');
  for (const filename of (await readdir(directory)).filter((name) => /^\d+_[\w-]+\.sql$/.test(name)).sort()) {
    const applied = await client.query('SELECT 1 FROM schema_migrations WHERE filename=$1', [filename]);
    if (applied.rowCount) continue;
    const sql = await readFile(join(directory, filename), 'utf8');
    await client.query('BEGIN');
    try {
      await client.query(sql);
      await client.query('INSERT INTO schema_migrations (filename) VALUES ($1)', [filename]);
      await client.query('COMMIT');
    } catch (error) {
      await client.query('ROLLBACK');
      throw error;
    }
    process.stdout.write(`Applied ${filename}\n`);
  }
} finally {
  await client.query('SELECT pg_advisory_unlock_all()');
  client.release();
  await pool.end();
}
