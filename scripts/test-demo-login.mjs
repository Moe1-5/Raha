import { readFile } from 'node:fs/promises';
import assert from 'node:assert/strict';
const allowed = new Set(['DEMO_GATE_USER', 'DEMO_GATE_PASSWORD', 'DEMO_ADMIN_PASSWORD']);
const env = Object.fromEntries((await readFile(new URL('../.demo/demo.env', import.meta.url), 'utf8'))
  .split(/\r?\n/).map(line => { const i = line.indexOf('='); return [line.slice(0, i), line.slice(i + 1)]; })
  .filter(([key]) => allowed.has(key)));
const base = process.env.DEMO_TEST_URL || 'http://127.0.0.1:4178';
const gate = await fetch(base + '/', { headers: { authorization: 'Basic ' + Buffer.from(env.DEMO_GATE_USER + ':' + env.DEMO_GATE_PASSWORD).toString('base64') } });
assert.equal(gate.status, 200);
const cookie = gate.headers.get('set-cookie')?.split(';')[0]; assert.ok(cookie);
// Verify the served frontend too: an available API alone cannot prove the
// customer received the build containing the visible seeding controls.
const main = (await gate.text()).match(/<script\b[^>]*src="([^"]+\.js)"/)?.[1]; assert.ok(main);
const mainResponse = await fetch(new URL(main, base), { headers: { cookie } }); assert.equal(mainResponse.status, 200);
const operationsFile = (await mainResponse.text()).match(/OperationsPage-[a-zA-Z0-9_-]+\.js/)?.[0]; assert.ok(operationsFile);
const operationsResponse = await fetch(base + '/assets/' + operationsFile, { headers: { cookie } }); assert.equal(operationsResponse.status, 200);
const operationsCode = await operationsResponse.text();
assert.ok(operationsCode.includes('data-demo-seed-shortcut'), 'The served build must contain the visible header shortcut');
assert.ok(operationsCode.includes('Demo data / Seeding'));
assert.ok(operationsCode.includes('Seed demo data'));
assert.ok(operationsCode.includes('Hotel booking emails'), 'The served admin build must include hotel email contacts');
assert.ok(operationsCode.includes('/booking-emails'));
const login = await fetch(base + '/backend/v1/access/login', {
  method: 'POST', headers: { cookie, 'content-type': 'application/json' },
  body: JSON.stringify({ email: 'demo-admin@example.invalid', password: env.DEMO_ADMIN_PASSWORD }),
});
assert.equal(login.status, 200);
const result = await login.json();
assert.equal(result.verificationRequired, false);
assert.equal(result.challengeToken, undefined); assert.equal(result.user.role, 'admin'); assert.ok(result.token);
const headers = { cookie, authorization: 'Bearer ' + result.token };
try {
  assert.equal((await fetch(base + '/backend/v1/auth/me', { headers })).status, 200);
  const demo = await fetch(base + '/backend/v1/admin/demo', { headers }); assert.equal(demo.status, 200);
  const data = await demo.json(); assert.equal(data.profiles.dense.bookings, 10000); assert.ok(data.runs.length > 0);
  const hotelsResponse = await fetch(base + '/backend/v1/admin/hotels', { headers }); assert.equal(hotelsResponse.status, 200);
  const hotel = (await hotelsResponse.json()).hotels[0]; assert.ok(hotel?.id);
  const emailSettings = await fetch(base + `/backend/v1/admin/hotels/${hotel.id}/booking-emails`, { headers }); assert.equal(emailSettings.status, 200);
  const settings = await emailSettings.json(); assert.ok(Array.isArray(settings.recipients)); assert.equal(typeof settings.enabled,'boolean');
} finally {
  assert.equal((await fetch(base + '/backend/v1/auth/logout', { method: 'POST', headers })).status, 200);
}
console.log('Demo verified: served frontend contains visible seeding tools and hotel booking-email controls; admin password login, normal role/session, seed and hotel email settings API access pass. Test session signed out. No seed action, settings changes or real email sent; no credentials printed.');
