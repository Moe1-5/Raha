import { expect,test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { MarketingImageSlider } from '../src/components/MarketingImageSlider';
import { TravelServices } from '../src/components/TravelServices';
import { HotelGallery } from '../src/portal/customer/HotelGallery';
import { hotelContent } from '../src/portal/customer/hotel-content';
import { allMediaPositions,defaultSiteImages,mediaImageLimit,SLIDE_INTERVAL_MS } from '../src/portal/shared/site-media';
import { HOTEL_SLIDE_INTERVAL_MS } from '../src/portal/customer/use-gallery';
import { travelWhatsappUrl,whatsappUrl } from '../src/lib/whatsapp';
import { existsSync } from 'node:fs';

test('hero defaults use production posters; each locale has independent one-or-many support',()=>{
  expect(SLIDE_INTERVAL_MS).toBe(5000);
  expect(HOTEL_SLIDE_INTERVAL_MS).toBe(3000);
  expect(defaultSiteImages('hero','ar')).toEqual(['/assets/production-posters/verta-ar.png']);
  expect(defaultSiteImages('hero','en')).toHaveLength(1);
  expect(defaultSiteImages('hero','tr')).toEqual(['/assets/production-posters/flights-tr.png','/assets/production-posters/bus-tr.png']);
  expect(defaultSiteImages('offers','tr')).toEqual([]);
  for(const slot of ['hero','offers','travel-flight','travel-bus'])expect(mediaImageLimit(slot)).toBe(24);
  expect(mediaImageLimit('brand-raha')).toBe(1);
  for(const [slot] of allMediaPositions)for(const lang of ['ar','en','tr'] as const)for(const src of defaultSiteImages(slot,lang))expect(existsSync(`public${src}`)).toBe(true);
});
test('one image is static, multiple images fade without buttons, empty galleries stay hidden',()=>{
  const slides=Array.from({length:24},(_,i)=>({src:`/assets/image-${i}.png`,label:`Slide ${i}`}));
  const single=renderToStaticMarkup(<MarketingImageSlider slides={slides.slice(0,1)} language="ar"/>);
  expect(single.match(/<img\b/g)).toHaveLength(1);
  expect(single).not.toContain('transition-opacity');
  expect(single).not.toContain('tabindex');
  const multiple=renderToStaticMarkup(<MarketingImageSlider slides={slides} language="tr"/>);
  expect(multiple.match(/<img\b/g)).toHaveLength(3);
  expect(multiple).toContain('transition-opacity');
  expect(multiple).toContain('aria-hidden="true"');
  expect(multiple).not.toContain('<button');
  expect(renderToStaticMarkup(<MarketingImageSlider slides={[]} language="en"/>)).toBe('');
});
test('travel remains optional before Arabic/English artwork is added, retaining Turkish defaults and its WhatsApp number',()=>{
  for(const lang of ['ar','en'] as const)expect(renderToStaticMarkup(<TravelServices language={lang}/>)).toBe('');
  const markup=renderToStaticMarkup(<TravelServices language="tr"/>);
  expect(markup).toContain('flights-tr.png');expect(markup).toContain('bus-tr.png');
  expect(markup.match(/https:\/\/wa.me\/905547490137/g)).toHaveLength(2);
  expect(travelWhatsappUrl('Test')).toContain('wa.me/905547490137');
  expect(whatsappUrl('Test')).not.toContain('wa.me/905547490137');
});
test('hotel gallery has no beige backdrop, image-relative arrows and a visible pause control above',()=>{
  const markup=renderToStaticMarkup(<HotelGallery content={hotelContent[0]}/>);
  expect(markup.indexOf('data-gallery-toolbar')).toBeLessThan(markup.indexOf('data-gallery-image-frame'));
  expect(markup).toContain('inset-x-2 top-1/2');
  expect(markup).toContain('w-auto max-w-full object-contain');
  expect(markup).not.toContain('bg-fawn-soft');
  expect(markup.match(/aria-pressed="false"/g)?.length).toBeGreaterThan(0);
});
