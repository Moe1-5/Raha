import { test } from 'node:test';
import assert from 'node:assert/strict';
import { stayDates, todayInSaudi } from './dates.js';

test('Saudi business day is used at the UTC date boundary', () => {
  assert.equal(todayInSaudi(new Date('2026-09-25T22:00:00Z')), '2026-09-26');
});

test('stay dates include check-in and exclude check-out', () => {
  const today = new Date();
  today.setUTCDate(today.getUTCDate() + 10);
  const start = today.toISOString().slice(0, 10);
  today.setUTCDate(today.getUTCDate() + 3);
  const end = today.toISOString().slice(0, 10);
  assert.deepEqual(stayDates(start, end), [start, new Date(Date.parse(start) + 86_400_000).toISOString().slice(0, 10), new Date(Date.parse(start) + 2 * 86_400_000).toISOString().slice(0, 10)]);
});

test('invalid and reversed dates are rejected', () => {
  assert.throws(() => stayDates('2028-02-30', '2028-03-02'));
  assert.throws(() => stayDates('2030-02-04', '2030-02-04'));
  assert.throws(() => stayDates('2030-02-04', '2030-02-03'));
});
