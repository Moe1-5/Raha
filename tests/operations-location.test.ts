import {test,expect} from 'bun:test';
import {operationsLocation,operationsSearch} from '../src/portal/shared/operations-location';
test('operations and finance section survive language/refresh navigation without form contents',()=>{
  const hotel='550e8400-e29b-41d4-a716-446655440000';
  const search=operationsSearch('?tab=finance&financeTab=refunds&password=secret&note=private',true,{hotelId:hotel,financeTab:'payouts'});
  expect(operationsLocation(search,true)).toEqual({tab:'finance',hotelId:hotel,financeTab:'payouts'});
  expect(search).not.toContain('password');expect(search).not.toContain('note');
  expect(operationsLocation('?tab=finance&hotel=invalid&financeTab=attack',false)).toEqual({tab:'overview',hotelId:'',financeTab:'exceptions'});
  expect(operationsLocation('?tab=security',false).tab).toBe('security');
});
