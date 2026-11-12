import { expect,test } from 'bun:test';
import { existsSync } from 'node:fs';
import { buildDemoCatalogue,demoImageKind } from '../src/lib/demo-catalogue';
import { hotelContent } from '../src/portal/customer/hotel-content';
import type { Hotel } from '../src/portal/api';

test('the demo reuses all six real production hotels and their existing images, not invented properties',()=>{
  const catalogue=buildDemoCatalogue([]);
  expect(catalogue.hotels.map(h=>h.slug)).toEqual(hotelContent.map(h=>h.slug));
  for(const hotel of catalogue.hotels) {
    expect(hotel.nameAr).toBe(hotelContent.find(h=>h.slug===hotel.slug)!.nameAr);
    expect(hotel.content.photos.length).toBeGreaterThanOrEqual(4);
    for(const photo of hotel.content.photos)expect(existsSync('public'+photo.src)).toBe(true);
  }
  for(const photo of catalogue.media.flatMap(m=>m.photos))expect(existsSync('public'+photo.src)).toBe(true);
  expect(catalogue.media.find(m=>m.slot==='hero'&&m.language==='tr')?.photos).toHaveLength(2);
});
test('manual local edits and private data are excluded, even when they reuse a production hotel slug',()=>{
  const source={...hotelContent[0],id:'old-database-id',nameEn:'Existing updated Verta name',content:{description:['محلي','Local','Yerel'],amenities:[],photos:[{src:'/assets/marketing/welcome.jpg',label:['ع','en','tr']}]},password_hash:'must-not-copy',totp_secret:'must-not-copy',customer_email:'private@example.invalid',bookings:[{guest:'Private guest'}]};
  const catalogue=buildDemoCatalogue([source as unknown as Hotel,{...hotelContent[1],slug:'local-only-test'}]);
  expect(catalogue.hotels[0].nameEn).toBe(hotelContent[0].nameEn);
  expect(catalogue.hotels[0].content.description).toEqual(hotelContent[0].description);
  expect(catalogue.hotels.some(h=>h.slug==='local-only-test')).toBe(false);
  const output=JSON.stringify(catalogue);
  for(const forbidden of ['Existing updated Verta name','old-database-id','password_hash','totp_secret','customer_email','private@example.invalid','Private guest','bookings'])expect(output).not.toContain(forbidden);
  catalogue.hotels[0].content.description[0]='Changed in demo';
  expect(source.content.description[0]).toBe('محلي');
});
test('empty manual test galleries cannot remove production demo photos; remote/private reads are rejected',()=>{
  const source={...hotelContent[0],content:{description:['ع','en','tr'] as [string,string,string],amenities:[],photos:[]}};
  expect(buildDemoCatalogue([source]).hotels[0].content.photos).toEqual(hotelContent[0].photos);
  expect(demoImageKind('/assets/production-posters/verta-ar.png')).toBe('asset');
  expect(demoImageKind('/v1/hotel-images/12345678-1234-1234-1234-123456789abc')).toBe('upload');
  for(const src of ['https://example.com/image.jpg','/v1/admin/site-images','/assets/../private.png','/assets/a.png?token=private','//example.com/a.png'])expect(()=>demoImageKind(src)).toThrow();
});
