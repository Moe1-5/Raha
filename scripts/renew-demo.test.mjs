import test from 'node:test';
import assert from 'node:assert/strict';
import { mkdtemp, readFile, writeFile, rm } from 'node:fs/promises';
import { tmpdir } from 'node:os';
import { join } from 'node:path';
import { renewDemo } from './renew-demo.mjs';

async function fixture(t, expiry = 'DEMO_GATE_EXPIRES_AT=2026-10-14T00:00:00.000Z') {
  const directory = await mkdtemp(join(tmpdir(), 'raha-demo-renew-test-'));
  t.after(() => rm(directory, { recursive: true, force: true }));
  await writeFile(join(directory, 'demo.env'), `DEMO_GATE_PASSWORD=fake-test-only\n${expiry}\nOTHER_SETTING=retained\n`);
  await writeFile(join(directory, 'client-access.md'), 'Private test credentials\nGate expires: old\nAuthenticator: fake-test-only\n');
  return directory;
}

test('seven-day renewal changes only expiry, preserving credentials and instructions', async t => {
  const directory = await fixture(t);
  const now = Date.parse('2026-10-14T10:00:00Z');
  assert.equal(await renewDemo(directory, 7, now), '2026-10-21T10:00:00.000Z');
  assert.equal(await readFile(join(directory, 'demo.env'), 'utf8'), 'DEMO_GATE_PASSWORD=fake-test-only\nDEMO_GATE_EXPIRES_AT=2026-10-21T10:00:00.000Z\nOTHER_SETTING=retained\n');
  assert.equal(await readFile(join(directory, 'client-access.md'), 'utf8'), 'Private test credentials\nGate expires: 2026-10-21T10:00:00.000Z\nAuthenticator: fake-test-only\n');
});

test('invalid duration does not mutate configuration', async t => {
  const directory = await fixture(t);
  const before = await readFile(join(directory, 'demo.env'), 'utf8');
  for (const days of [0, 8, NaN, 1.5]) await assert.rejects(renewDemo(directory, days));
  assert.equal(await readFile(join(directory, 'demo.env'), 'utf8'), before);
});

test('duplicate expiry fails closed before writing either file', async t => {
  const directory = await fixture(t, 'DEMO_GATE_EXPIRES_AT=old\nDEMO_GATE_EXPIRES_AT=duplicate');
  const before = await readFile(join(directory, 'client-access.md'), 'utf8');
  await assert.rejects(renewDemo(directory, 7), /exactly one expiry/);
  assert.equal(await readFile(join(directory, 'client-access.md'), 'utf8'), before);
});
