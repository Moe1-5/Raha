import { test,expect } from 'bun:test';
import { stayFingerprint } from '../src/portal/customer/booking-state';
import { parseStaySelection } from '../src/portal/customer/stay-selection';
import { defaultSiteImages,resolveSiteImages,mediaPositions } from '../src/portal/shared/site-media';
import { operationsLocation } from '../src/portal/shared/operations-location';
import { existsSync } from 'node:fs';
const stay={hotelId:'11111111-1111-4111-8111-111111111111',roomTypeId:'22222222-2222-4222-8222-222222222222',checkIn:'2026-12-01',checkOut:'2026-12-03',rooms:1,guests:2};
test('changing/removing coupon invalidates a quote and navigation never accepts client pricing',()=>{
  expect(stayFingerprint({...stay,discountCode:'SAVE20'})).not.toBe(stayFingerprint(stay));
  expect(stayFingerprint({...stay,discountCode:'save20'})).toBe(stayFingerprint({...stay,discountCode:'SAVE20'}));
  expect(parseStaySelection({...stay,discountCode:'SAVE20',discountHalalas:999999,totalHalalas:1})).toEqual({...stay,discountCode:'SAVE20'});
  expect(parseStaySelection({...stay,discountCode:'../../admin'})).toBeNull();
});
test('explicit removal hides default media only for the configured locale',()=>{
  const entries=[{slot:'hero',language:'ar' as const,photos:[]}];
  expect(resolveSiteImages(entries,'hero','ar',['old.jpg'])).toEqual([]);
  expect(resolveSiteImages(entries,'hero','en',['old.jpg'])).toEqual(['old.jpg']);
  expect(resolveSiteImages([{slot:'offers',language:'en',photos:[{src:'/assets/promo.jpeg',label:['ع','en','tr']}]}],'offers','en',[])).toEqual(['/assets/promo.jpeg']);
});
test('every managed position retains valid bundled defaults and privileged sections stay admin-only',()=>{
  for(const [slot] of mediaPositions) for(const language of ['ar','en','tr'] as const) for(const src of defaultSiteImages(slot,language)) expect(existsSync(`public${src}`)).toBe(true);
  for(const tab of ['media','discounts']){expect(operationsLocation(`?tab=${tab}`,true).tab).toBe(tab);expect(operationsLocation(`?tab=${tab}`,false).tab).toBe('overview');}
});
