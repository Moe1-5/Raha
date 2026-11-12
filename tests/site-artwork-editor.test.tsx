import { expect,test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { SiteMedia,MediaLanguageEditor,HotelMarketingMedia } from '../src/portal/operations/SiteMedia';
import { PhotoCollectionEditor } from '../src/portal/operations/PhotoCollectionEditor';
import { siteArtworkPositions,hotelArtworkPositions,upsertMediaEntry,type MediaEntry } from '../src/portal/shared/site-media';
import { hotelContent } from '../src/portal/customer/hotel-content';

test('website artwork menu contains only general positions, with no hotel-specific names or room slots',()=>{
  expect(siteArtworkPositions.map(p=>p[0])).toEqual(['hero','hero-background','offers','brand-raha','brand-rfm','travel-flight','travel-bus','welcome','transport']);
  expect(siteArtworkPositions.some(p=>/verta|rafahya|miraj|diwan|arjwan|abraj|room|buffet|lobby/i.test(p.join(' ')))).toBe(false);
  const markup=renderToStaticMarkup(<SiteMedia token="test"/>);
  expect(markup.match(/type="file"/g)).toHaveLength(3);
  expect(markup.match(/<form\b/g)).toHaveLength(3);
  for(const lang of ['ar','en','tr'])expect(markup).toContain('data-media-language="'+lang+'"');
  expect(markup).not.toContain('Display language');
});
test('hotel-specific homepage controls are retained only under the selected property',()=>{
  expect(hotelArtworkPositions('verta-hotel-mahbas').map(p=>p[0])).toEqual(['verta-card','verta-room','verta-buffet']);
  expect(hotelArtworkPositions('rafahya-al-kiram').map(p=>p[0])).toContain('rafahya-lobby');
  expect(hotelArtworkPositions('new-hotel')).toEqual([]);
  const markup=renderToStaticMarkup(<HotelMarketingMedia hotel={hotelContent[0]} token="test"/>);
  expect(markup).toContain('value="verta-room"');
  expect(markup).not.toContain('value="rafahya-room"');
});
test('saving/removing one language retains the other two and unrelated positions',()=>{
  const photo={src:'/assets/marketing/welcome.jpg',label:['ع','English','Türkçe'] as [string,string,string]};
  const entries:MediaEntry[]=['ar','en','tr'].map(language=>({slot:'hero',language:language as MediaEntry['language'],photos:[photo]}));
  const background:MediaEntry={slot:'hero-background',language:'ar',photos:[photo]};
  const result=upsertMediaEntry([...entries,background],{slot:'hero',language:'en',photos:[]});
  expect(result.find(e=>e.slot==='hero'&&e.language==='en')?.photos).toEqual([]);
  for(const language of ['ar','tr'])expect(result.find(e=>e.slot==='hero'&&e.language===language)).toEqual(entries.find(e=>e.language===language));
  expect(result.find(e=>e.slot==='hero-background')).toEqual(background);
  expect(entries[1].photos).toHaveLength(1);
});
test('each language shows its own saved artwork, caption and independent save control',()=>{
  const photo={src:'/assets/marketing/welcome.jpg',label:['الوصف العربي','English caption','Türkçe açıklama'] as [string,string,string]};
  const entries:MediaEntry[]=[{slot:'welcome',language:'en',photos:[photo]},{slot:'welcome',language:'ar',photos:[]}];
  const position=siteArtworkPositions.find(p=>p[0]==='welcome')!;
  const noop=()=>{};
  const markup=renderToStaticMarkup(<MediaLanguageEditor token="test" position={position} language="en" entries={entries} loaded onSaved={noop} onStatus={noop}/>);
  expect(markup).toContain('value="English caption"');
  expect(markup).not.toContain('value="الوصف العربي"');
  expect(markup).not.toContain('value="Türkçe açıklama"');
  expect(markup).toContain('English —');
  const blank=renderToStaticMarkup(<MediaLanguageEditor token="test" position={position} language="ar" entries={entries} loaded onSaved={noop} onStatus={noop}/>);
  expect(blank).not.toContain('type="text"');
  expect(blank).not.toContain('value="الوصف العربي"');
  const regular=renderToStaticMarkup(<PhotoCollectionEditor photos={[photo]} token="test" onChange={noop}/>);
  expect(regular.match(/<input\b/g)).toHaveLength(3);
});
