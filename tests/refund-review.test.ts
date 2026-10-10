import { test, expect } from 'bun:test';
import { localizeError } from '../src/portal/shared/error-messages';

test('refund guard failures have Arabic messages and preserve English when selected', () => {
  for (const message of [
    'Refund amount exceeds unreserved payment balance',
    'Refund would consume the hotel share; reconcile the ledger first',
    'Hotel share exceeds payment balance after refunds',
    'Finance simulation requires local mock payments; real money execution is disabled',
    'Booking funding is ambiguous; financial reconciliation is required',
    'Simulation reference does not match refund',
    'Only uncertain refunds can be reconciled',
  ]) {
    expect(localizeError(message,'ar')).toMatch(/[\u0600-\u06ff]/);
    expect(localizeError(message,'en')).toBe(message);
  }
});
