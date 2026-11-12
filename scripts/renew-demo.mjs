import { readFile, writeFile } from 'node:fs/promises';
import { dirname, resolve } from 'node:path';
import { fileURLToPath } from 'node:url';

// Explicit operator action only: restarting Docker never extends demo access.
export async function renewDemo(directory, days, now = Date.now()) {
  if (!Number.isInteger(days) || days < 1 || days > 7 || !Number.isFinite(now)) {
    throw new Error('Choose an explicit demo access duration of 1–7 days.');
  }
  const envPath = resolve(directory, 'demo.env');
  const instructionsPath = resolve(directory, 'client-access.md');
  const [env, instructions] = await Promise.all([
    readFile(envPath, 'utf8'), readFile(instructionsPath, 'utf8'),
  ]);
  const expiryLine = /^DEMO_GATE_EXPIRES_AT=[^\r\n]*$/gm;
  const instructionsLine = /^Gate expires: [^\r\n]*$/gm;
  if ([...env.matchAll(expiryLine)].length !== 1 || [...instructions.matchAll(instructionsLine)].length !== 1) {
    throw new Error('Expected exactly one expiry in each existing demo configuration file. Nothing changed.');
  }
  const expiry = new Date(now + days * 86_400_000).toISOString();
  await writeFile(instructionsPath, instructions.replace(instructionsLine, () => `Gate expires: ${expiry}`), { mode: 0o600 });
  await writeFile(envPath, env.replace(expiryLine, () => `DEMO_GATE_EXPIRES_AT=${expiry}`), { mode: 0o600 });
  return expiry;
}

if (process.argv[1] && resolve(process.argv[1]) === fileURLToPath(import.meta.url)) {
  if (process.argv.length !== 4 || process.argv[2] !== '--days') {
    throw new Error('Usage: node scripts/renew-demo.mjs --days 7');
  }
  const directory = resolve(dirname(fileURLToPath(import.meta.url)), '../.demo');
  const expiry = await renewDemo(directory, Number(process.argv[3]));
  console.log(`Demo access expires: ${expiry}. Credentials and database retained. Recreate the gateway to apply.`);
}
