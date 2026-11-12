import { expect,test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import { TravelServicesContent,travelCopy } from '../src/components/TravelServices';
import { MediaLanguageEditor } from '../src/portal/operations/SiteMedia';
import { optionalMediaVisibility,siteArtworkPositions,upsertMediaEntry,SLIDE_INTERVAL_MS,type MediaEntry } from '../src/portal/shared/site-media';

const languages=['ar','en','tr'] as const;
const photo={src:'/assets/marketing/welcome.jpg',label:['الصورة','Image','Görsel'] as [string,string,string]};
const flight=[{src:photo.src,label:'Custom flight artwork'}],bus=[{src:'/assets/marketing/transport.jpg',label:'Custom bus artwork'}],offers=[{src:'/assets/production-posters/verta-ar.png',label:'Custom offer'}];
test('flight and bus cards are localized and independently available in all three languages',()=>{
  for(const language of languages) {
    const page=renderToStaticMarkup(<TravelServicesContent language={language} flight={flight} bus={bus} offers={[]}/>);
    expect(page).toContain('lang="'+language+'"');
    expect(page).toContain('dir="'+(language==='ar'?'rtl':'ltr')+'"');
    expect(page).toContain(travelCopy[language].title);
    expect(page).toContain(travelCopy[language].flight.title);
    expect(page).toContain(travelCopy[language].bus.title);
    expect(page.match(/data-service=/g)).toHaveLength(2);
    expect(page.match(/https:\/\/wa.me\/905547490137/g)).toHaveLength(2);
    expect(page).not.toContain('data-optional-offers');
    expect(page).not.toContain('transition-opacity');
  }
});
test('an offer can be displayed alone without empty travel cards or a travel contact footer',()=>{
  for(const language of languages) {
    const page=renderToStaticMarkup(<TravelServicesContent language={language} flight={[]} bus={[]} offers={offers}/>);
    expect(page).toContain('id="offers"');expect(page.match(/id="offers"/g)).toHaveLength(1);
    expect(page).toContain(travelCopy[language].offers);
    expect(page).not.toContain('data-service');expect(page).not.toContain('id="travel-services"');
    expect(page).not.toContain('905547490137');
  }
});
test('a language with no travel or offers has no empty section or anchor',()=>{
  for(const language of languages)expect(renderToStaticMarkup(<TravelServicesContent language={language} flight={[]} bus={[]} offers={[]}/>)).toBe('');
});
test('a single enabled service stays compact; offers have their own valid anchor beside it',()=>{
  const page=renderToStaticMarkup(<TravelServicesContent language="en" flight={[]} bus={bus} offers={offers}/>);
  expect(page).toContain('data-service="travel-bus"');expect(page).not.toContain('data-service="travel-flight"');
  expect(page).toContain('mx-auto max-w-lg');expect(page).not.toContain('md:grid-cols-2');
  expect(page.match(/id="offers"/g)).toHaveLength(1);
});
test('publishing or hiding one optional gallery cannot turn another language or service on/off',()=>{
  let entries:MediaEntry[]=[];
  for(const slot of ['offers','travel-flight','travel-bus'])expect(optionalMediaVisibility(entries,'en')[slot==='offers'?'offers':slot==='travel-flight'?'flight':'bus']).toBe(false);
  entries=upsertMediaEntry(entries,{slot:'travel-flight',language:'ar',photos:[photo]});
  entries=upsertMediaEntry(entries,{slot:'offers',language:'en',photos:[photo]});
  expect(optionalMediaVisibility(entries,'ar')).toEqual({flight:true,bus:false,travel:true,offers:false});
  expect(optionalMediaVisibility(entries,'en')).toEqual({flight:false,bus:false,travel:false,offers:true});
  entries=upsertMediaEntry(entries,{slot:'travel-flight',language:'tr',photos:[]});
  entries=upsertMediaEntry(entries,{slot:'travel-bus',language:'tr',photos:[]});
  expect(optionalMediaVisibility(entries,'tr')).toEqual({flight:false,bus:false,travel:false,offers:false});
  expect(optionalMediaVisibility(entries,'ar').flight).toBe(true);
  entries=upsertMediaEntry(entries,{slot:'travel-flight',language:'ar',photos:[]});
  expect(optionalMediaVisibility(entries,'ar').travel).toBe(false);
  expect(optionalMediaVisibility(entries,'en').offers).toBe(true);
});
test('optional admin positions explain publication and offer an explicit per-language hide control',()=>{
  for(const slot of ['offers','travel-flight','travel-bus'])for(const language of languages) {
    const page=renderToStaticMarkup(<MediaLanguageEditor token="test" position={siteArtworkPositions.find(p=>p[0]===slot)!} language={language}
      entries={[{slot,language,photos:[photo]}]} loaded onSaved={()=>{}} onStatus={()=>{}}/>);
    expect(page).toContain('إخفاء هذا القسم لهذه اللغة');
    expect(page).toContain('قسم اختياري لكل لغة');expect(page).not.toContain('الموقع التركي فقط');
    expect(page).toContain('24');
  }
});
test('multiple service images keep the five-second animation while a single image stays static',()=>{
  expect(SLIDE_INTERVAL_MS).toBe(5000);
  const page=renderToStaticMarkup(<TravelServicesContent language="ar" flight={[...flight,{src:bus[0].src,label:'Second flight artwork'}]} bus={[]} offers={[]}/>);
  expect(page).toContain('transition-opacity');expect(page).toContain('تتغير الصور كل خمس ثوان');
});
