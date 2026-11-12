import { expect, test } from 'bun:test';
import { blankDiscountForm, discountMoney, discountRequest, discountState } from '../src/portal/operations/discount-form';
import { localizeError } from '../src/portal/shared/error-messages';

const valid = { ...blankDiscountForm(), value: '20', startsAt: '2026-11-01T12:00', endsAt: '2026-11-02T12:00', maxUses: '10' };

test('blank codes request generation; custom codes are normalized and exact SAR cents are retained', () => {
  expect(discountRequest(valid)).not.toHaveProperty('code');
  expect(discountRequest({ ...valid, code: ' save20 ' }).code).toBe('SAVE20');
  expect(discountRequest({ ...valid, code: 'summer_10-off' }).code).toBe('SUMMER_10-OFF');
  expect(discountRequest({ ...valid, code: '   ' })).not.toHaveProperty('code');
  expect(discountRequest({ ...valid, kind: 'fixed', value: '10.29', cap: '2.01', minimum: '100.1' })).toMatchObject({ value: 1029, maxDiscountHalalas: 201, minimumHalalas: 10010 });
  expect(discountMoney('0.01')).toBe(1);
  expect(discountMoney('1000000')).toBe(100000000);
  expect(discountMoney('', true)).toBe(0);
});

test('reject rounding, blank required amounts, excessive values and malformed codes', () => {
  for (const value of ['1.001', '-1', 'Infinity', '1e2', '', '1000000.01']) expect(() => discountMoney(value)).toThrow();
  for (const patch of [{value:''}, {value:'1.5'}, {value:'91'}, {cap:'0'}, {minimum:'-1'}, {code:'../../admin'}, {code:'SAVE 20'}, {code:'AB'}, {code:'X'.repeat(33)}, {maxUses:'0'}, {maxUses:'1.5'}, {maxUses:'1000001'}]) {
    expect(() => discountRequest({ ...valid, ...patch })).toThrow();
  }
});

test('bad, equal and reversed schedule boundaries are rejected before API submission', () => {
  for (const endsAt of ['', 'not-a-date', valid.startsAt, '2026-10-31T12:00']) expect(() => discountRequest({ ...valid, endsAt })).toThrow('Discount end must be after its start');
  expect(discountRequest(valid).startsAt).toBe(new Date(valid.startsAt).toISOString());
});

const status = { isActive: true, startsAt: '2026-11-01T00:00:00Z', endsAt: '2026-11-02T00:00:00Z', used: 0, reserved: 0, maxUses: 2 };
const now = Date.parse('2026-11-01T12:00:00Z');
test('availability labels distinguish schedule, expiry and temporary usage reservations', () => {
  expect(discountState(status, now)).toBe('available');
  expect(discountState({...status,isActive:false},now)).toBe('disabled');
  expect(discountState(status,Date.parse(status.startsAt)-1)).toBe('scheduled');
  expect(discountState(status,Date.parse(status.endsAt))).toBe('expired');
  expect(discountState({...status,used:2},now)).toBe('exhausted');
  expect(discountState({...status,used:1,reserved:1},now)).toBe('reserved');
});

test('new discount validation failures are localized without changing English', () => {
  const errors=['Discount amounts must use at most two decimal places','Discount amount is outside the supported range','Enter a valid discount code','Select a valid discount type','Enter a valid discount value','Discount cap must be greater than zero','Discount end must be after its start','Discount usage limit must be between 1 and 1000000'];
  for (const message of errors) {
    expect(localizeError(message,'ar')).toMatch(/[\u0600-\u06ff]/);
    expect(localizeError(message,'en')).toBe(message);
  }
});
