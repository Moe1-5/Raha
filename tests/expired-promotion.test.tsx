import { expect,test } from 'bun:test';
import { renderToStaticMarkup } from 'react-dom/server';
import App from '../src/App';
import { translations } from '../src/i18n';

test('expired seasonal section and its copy are removed in every language; Turkish travel stays',()=>{
  const stored=Object.getOwnPropertyDescriptor(globalThis,'localStorage');
  const doc=Object.getOwnPropertyDescriptor(globalThis,'document');
  try {
    for(const language of ['ar','en','tr'] as const) {
      Object.defineProperty(globalThis,'localStorage',{configurable:true,value:{getItem:()=>language,setItem:()=>{}}});
      Object.defineProperty(globalThis,'document',{configurable:true,value:{documentElement:{lang:language}}});
      const page=renderToStaticMarkup(<App/>);
      for(const oldText of ['عزنا بطبعنا','عرض موسمي محدود','خلال سبتمبر','National Day offer','September special','Limited seasonal offer','Milli Gün kampanyası','Eylül ayı özel fiyatı'])expect(page).not.toContain(oldText);
      for(const oldKey of ['campaignKicker','septemberOffer','offerTitle','offerBody','getOffer'])expect(Object.keys(translations[language])).not.toContain(oldKey);
      expect(page).not.toContain('<section id="offers"');
      for(const id of ['hotels','hotel-photos','about','reservation'])expect(page).toContain(`id="${id}"`);
      if(language==='tr')expect(page).toContain('id="travel-services"');
      else expect(page).not.toContain('id="travel-services"');
    }
  } finally {
    if(stored)Object.defineProperty(globalThis,'localStorage',stored);else Reflect.deleteProperty(globalThis,'localStorage');
    if(doc)Object.defineProperty(globalThis,'document',doc);else Reflect.deleteProperty(globalThis,'document');
  }
});
