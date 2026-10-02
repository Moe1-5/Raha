import { test } from 'node:test';
import assert from 'node:assert/strict';
import { randomUUID } from 'node:crypto';
import { spawn } from 'node:child_process';
import { readdir } from 'node:fs/promises';
import { pool } from './db.js';

test('concurrent release jobs apply each migration once in an isolated test schema', async () => {
  const schema = `migration_test_${randomUUID().replaceAll('-', '')}`;
  assert.match(schema, /^migration_test_[a-f0-9]{32}$/);
  const database = new URL(process.env.DATABASE_URL!);
  database.searchParams.set('options', `-c search_path=${schema},public`);
  const runMigration = () => new Promise<{ code: number | null; output: string; errors: string }>((resolve, reject) => {
    const child = spawn(process.execPath, ['--import', 'tsx', 'src/cli/migrate.ts'], {
      env: { ...process.env, DATABASE_URL: database.toString() }, stdio: ['ignore', 'pipe', 'pipe'], timeout: 20_000
    });
    let output = ''; let errors = '';
    child.stdout.on('data', chunk => { output += String(chunk); });
    child.stderr.on('data', chunk => { errors += String(chunk); });
    child.on('error', reject);
    child.on('close', code => resolve({ code, output, errors }));
  });
  try {
    await pool.query(`CREATE SCHEMA "${schema}"`);
    const results = await Promise.all([runMigration(), runMigration()]);
    for (const result of results) assert.equal(result.code, 0, result.errors);
    const expected = (await readdir('migrations')).filter(name => /^\d+_[\w-]+\.sql$/.test(name)).sort();
    const applied = await pool.query<{ filename: string }>(`SELECT filename FROM "${schema}".schema_migrations ORDER BY filename`);
    assert.deepEqual(applied.rows.map(row => row.filename), expected);
    for (const filename of expected) assert.equal(results.filter(result => result.output.includes(`Applied ${filename}`)).length, 1);
    const repeated = await runMigration();
    assert.equal(repeated.code, 0, repeated.errors);
    assert.equal(repeated.output.includes('Applied'), false);
  } finally {
    // Only remove the uniquely named schema created by this test, never public
    // or a caller-provided schema. Tests must use a disposable database.
    await pool.query(`DROP SCHEMA IF EXISTS "${schema}" CASCADE`);
    await pool.end();
  }
});
