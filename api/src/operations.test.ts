import { test } from 'node:test';
import assert from 'node:assert/strict';
import { nextStayStatus } from './stay-state.js';

test('staff stay transitions use the hotel business date', () => {
  assert.deepEqual(nextStayStatus('confirmed', 'check-in', '2030-03-01', '2030-03-03', '2030-03-01'), { status: 'checked_in', reused: false });
  assert.deepEqual(nextStayStatus('checked_in', 'check-out', '2030-03-01', '2030-03-03', '2030-03-02'), { status: 'checked_out', reused: false });
  assert.deepEqual(nextStayStatus('confirmed', 'no-show', '2030-03-01', '2030-03-03', '2030-03-02'), { status: 'no_show', reused: false });
  assert.deepEqual(nextStayStatus('no_show', 'no-show', '2030-03-01', '2030-03-03', '2030-03-02'), { status: 'no_show', reused: true });
  assert.throws(() => nextStayStatus('confirmed', 'no-show', '2030-03-01', '2030-03-03', '2030-03-01'));
  assert.throws(() => nextStayStatus('checked_out', 'check-in', '2030-03-01', '2030-03-03', '2030-03-02'));
});
