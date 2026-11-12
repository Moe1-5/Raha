import { createContext,useContext,useEffect,useState,type ReactNode } from 'react';
import { useResource } from './hooks';
import { hotelImageSrc,type HotelPresentation } from '../api';
import type { Language } from '../../i18n';
export type MediaPhoto=HotelPresentation['photos'][number];
export type MediaEntry={slot:string;language:Language;photos:MediaPhoto[]};
export const mediaPositions=[['hero','الصورة الرئيسية','Main banner'],['offers','صور العروض','Offer images'],['brand-raha','شعار رحلة الراحة','Raha logo'],['brand-rfm','شعار RFM','RFM logo'],['verta-room','غرفة فيرتا في الرئيسية','Verta room highlight'],['verta-buffet','بوفيه فيرتا','Verta buffet'],['rafahya-room','غرفة رفاهية الكرام في الرئيسية','Rafahya room highlight'],['rafahya-buffet','بوفيه رفاهية الكرام','Rafahya buffet'],['rafahya-lobby','استقبال رفاهية الكرام','Rafahya lobby'],['miraj','بطاقة ميراج التسويقية','Miraj marketing card'],['diwan','بطاقة الديوان التسويقية','Diwan marketing card'],['arjwan','بطاقة أرجوان التسويقية','Arjwan marketing card'],['abraj','بطاقة أبراج طابة التسويقية','Abraj marketing card'],['welcome','صورة الاستقبال والخدمات','Welcome / services image'],['transport','صورة النقل','Transport image']] as const;
const MediaContext=createContext<MediaEntry[]>([]);
export const additionalMediaPositions=[['travel-flight','صور خدمات الطيران','Flight service images'],['travel-bus','صور خدمات الحافلات','Bus service images'],['verta-card','صورة بطاقة فيرتا الرئيسية','Verta landing card'],['rafahya-card','صورة بطاقة رفاهية الكرام الرئيسية','Rafahya landing card']] as const;
export const allMediaPositions=[mediaPositions[0],['hero-background','خلفية القسم الرئيسي (جهة الصورة)','Hero background (poster half)'] as const,...mediaPositions.slice(1),...additionalMediaPositions];
export type MediaPosition=readonly [string,string,string];
/** This menu contains site-wide artwork only; property-specific overrides belong in Catalog. */
export const siteArtworkPositions:MediaPosition[]=[
  ['hero','صور القسم الرئيسي','Hero slideshow'],
  ['hero-background','خلفية القسم الرئيسي (جهة الصورة)','Hero background (poster half)'],
  ['offers','صور العروض','Offer artwork'],
  ['brand-raha','الشعار الرئيسي','Primary brand logo'],
  ['brand-rfm','شعار الشريك','Partner logo'],
  ['travel-flight','صور خدمات الطيران','Flight service artwork'],
  ['travel-bus','صور خدمات الحافلات','Bus service artwork'],
  ['welcome','صورة الضيافة والاستقبال','Hospitality image'],
  ['transport','صورة خدمات النقل','Transport image'],
];
export function hotelArtworkPositions(slug:string):MediaPosition[] {
  const card:MediaPosition=['','غلاف البطاقة في الرئيسية','Homepage card artwork'];
  const room:MediaPosition=['','صورة الغرف في الرئيسية','Homepage room highlight'];
  const buffet:MediaPosition=['','صورة البوفيه في الرئيسية','Homepage buffet highlight'];
  const lobby:MediaPosition=['','صورة الاستقبال في الرئيسية','Homepage lobby highlight'];
  if(slug==='verta-hotel-mahbas')return [['verta-card',card[1],card[2]],['verta-room',room[1],room[2]],['verta-buffet',buffet[1],buffet[2]]];
  if(slug==='rafahya-al-kiram')return [['rafahya-card',card[1],card[2]],['rafahya-room',room[1],room[2]],['rafahya-buffet',buffet[1],buffet[2]],['rafahya-lobby',lobby[1],lobby[2]]];
  const slots:Record<string,string>={'miraj-tayba':'miraj','diwan-al-hijrah':'diwan','arjwan-al-rose':'arjwan','abraj-tabah':'abraj'};
  return slots[slug]?[[slots[slug],card[1],card[2]]]:[];
}
export const SLIDE_INTERVAL_MS=5000;
export const isOptionalMediaPosition=(slot:string)=>['offers','travel-flight','travel-bus'].includes(slot);
export const mediaImageLimit=(slot:string)=>['hero','offers','travel-flight','travel-bus'].includes(slot)?24:1;
export function defaultSiteImages(slot:string,language:Language):string[] {
  if(slot==='hero')return language==='tr'?['/assets/production-posters/flights-tr.png','/assets/production-posters/bus-tr.png']:['/assets/production-posters/verta-ar.png'];
  if(slot==='offers')return [];
  if(slot==='travel-flight'||slot==='travel-bus')return language==='tr'?[`/assets/production-posters/${slot==='travel-flight'?'flights':'bus'}-tr.png`]:[];
  if(slot==='verta-card'||slot==='rafahya-card')return [`/assets/production-posters/${slot==='verta-card'?'verta':'rafahya'}-${language==='tr'?'tr':'ar'}.png`];
  const paths:Record<string,string>={'brand-raha':'/assets/rihlat-al-raha-logo.jpeg','brand-rfm':'/assets/rfm-group-logo.png','verta-room':'/assets/marketing/verta-room.jpg','verta-buffet':'/assets/marketing/verta-buffet.jpg','rafahya-room':'/assets/marketing/rafahya-room.jpg','rafahya-buffet':'/assets/marketing/raf-buffet.jpg','rafahya-lobby':'/assets/marketing/rafahya-lobby.jpg',miraj:'/assets/marketing/miraj-taiba.jpg',diwan:'/assets/marketing/diwan-al-hijrah.jpg',arjwan:'/assets/marketing/arjwan-rose.jpg',abraj:'/assets/marketing/abraj-tabah.jpg',welcome:'/assets/marketing/welcome.jpg',transport:'/assets/marketing/transport.jpg'};
  return paths[slot]?[paths[slot]]:[];
}
export function SiteMediaProvider({children}:{children:ReactNode}) {
  const data=useResource<{media:MediaEntry[]}>('/v1/site-media');
  const [savedMedia,setSavedMedia]=useState<MediaEntry[]>([]);
  useEffect(()=>{if(data.data)setSavedMedia(data.data.media);},[data.data]);
  useEffect(()=>{const refresh=()=>data.refresh();window.addEventListener('raha-media-changed',refresh);return()=>window.removeEventListener('raha-media-changed',refresh);},[data.refresh]);
  return <MediaContext.Provider value={data.data?.media||savedMedia}>{children}</MediaContext.Provider>;
}
export function resolveSiteImages(entries:MediaEntry[],slot:string,language:Language,fallback:string[]) {
  const entry=entries.find(e=>e.slot===slot&&e.language===language);
  return entry?entry.photos.map(p=>hotelImageSrc(p.src)):fallback;
}
export function optionalMediaVisibility(entries:MediaEntry[],language:Language) {
  const visible=(slot:string)=>resolveSiteImages(entries,slot,language,defaultSiteImages(slot,language)).length>0;
  const flight=visible('travel-flight'),bus=visible('travel-bus');
  return {flight,bus,travel:flight||bus,offers:visible('offers')};
}
export function upsertMediaEntry(entries:MediaEntry[],saved:MediaEntry):MediaEntry[] {
  return [...entries.filter(entry=>entry.slot!==saved.slot||entry.language!==saved.language),saved];
}
export function useSiteMedia() {
  const entries=useContext(MediaContext);
  const configured=(slot:string,language:Language)=>entries.some(e=>e.slot===slot&&e.language===language);
  const slides=(slot:string,language:Language,fallbackLabel:string)=>resolveSiteImages(entries,slot,language,defaultSiteImages(slot,language)).map((src,index)=>({src,label:entries.find(e=>e.slot===slot&&e.language===language)?.photos[index]?.label[{ar:0,en:1,tr:2}[language]]||fallbackLabel}));
  return {configured,slides,optionalSections:(language:Language)=>optionalMediaVisibility(entries,language),images:(slot:string,language:Language,fallback:string[])=>resolveSiteImages(entries,slot,language,fallback),image:(slot:string,language:Language,fallback:string)=>resolveSiteImages(entries,slot,language,[fallback])[0]||'',alt:(slot:string,language:Language,fallback:string,index=0)=>entries.find(e=>e.slot===slot&&e.language===language)?.photos[index]?.label[{ar:0,en:1,tr:2}[language]]||fallback};
}
