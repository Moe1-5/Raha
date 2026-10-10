import {test,expect} from 'bun:test';
import {groupHotels,cityLabel} from '../src/portal/customer/hotel-groups';
import {localizeError} from '../src/portal/shared/error-messages';

test('new cities remain visible in their own sections, retaining the existing city order',()=>{
  const hotels=[{id:1,city:'jeddah'},{id:2,city:'makkah'},{id:3,city:'riyadh'},{id:4,city:'jeddah'},{id:5,city:'madinah'}];
  expect(groupHotels(hotels).map(group=>group.city)).toEqual(['makkah','madinah','jeddah','riyadh']);
  expect(groupHotels(hotels).find(group=>group.city==='jeddah')?.hotels.map(hotel=>hotel.id)).toEqual([1,4]);
});
test('city labels use configured translations and never call an unknown city Madinah',()=>{
  const ar=(a:string)=>a,en=(_a:string,e:string)=>e;
  expect(cityLabel({city:'jeddah',cityNameAr:'جدة',cityNameEn:'Jeddah'},ar)).toBe('جدة');
  expect(cityLabel({city:'jeddah',cityNameAr:'جدة',cityNameEn:'Jeddah'},en)).toBe('Jeddah');
  expect(cityLabel({city:'riyadh'},en)).toBe('riyadh');
  expect(cityLabel({city:'madinah'},en)).toBe('Madinah');
  expect(localizeError('Choose a registered city','ar')).toContain('مدينة');
});
