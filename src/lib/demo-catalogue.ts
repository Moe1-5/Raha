import type { Hotel } from '../portal/api';
import { hotelContent } from '../portal/customer/hotel-content';
import { allMediaPositions,defaultSiteImages,type MediaEntry } from '../portal/shared/site-media';

export type DemoCatalogue = {
  version:1;
  source:'bundled-production-catalogue';
  hotels:{slug:string;nameAr:string;nameEn:string;nameTr:string;city:string;cityNameAr?:string;cityNameEn?:string;cityNameTr?:string;content:{description:[string,string,string];amenities:[string,string,string][];photos:{src:string;label:[string,string,string]}[]}}[];
  media:MediaEntry[];
};

/** Public presentation only. Never spread source records or copy account/history IDs. */
export function buildDemoCatalogue(_ignoredLocalRecords:Hotel[]=[]):DemoCatalogue {
  const hotels=hotelContent.map(original=>{
    const hotel=original;
    return {
      slug:hotel.slug,nameAr:hotel.nameAr,nameEn:hotel.nameEn,nameTr:hotel.nameTr,city:hotel.city,
      content:{description:[...hotel.description] as [string,string,string],amenities:hotel.amenities.map(a=>[...a] as [string,string,string]),photos:hotel.photos.map(p=>({src:p.src,label:[...p.label] as [string,string,string]}))},
    };
  });
  // Existing bundled production artwork, not arbitrary temporary local hero uploads.
  const media:MediaEntry[]=allMediaPositions.flatMap(([slot,ar,en])=>
    (['ar','en','tr'] as const).map(language=>({slot,language,photos:defaultSiteImages(slot,language).map(src=>({src,label:[ar,en,en] as [string,string,string]}))})));
  return {version:1,source:'bundled-production-catalogue',hotels,media};
}

/** Only same-origin public assets/normalized uploads are copied into the demo. */
export function demoImageKind(src:string):'asset'|'upload' {
  if(/^\/assets\/[a-zA-Z0-9/_-]+\.(?:jpe?g|png|webp|avif)$/i.test(src))return 'asset';
  if(/^\/v1\/hotel-images\/[a-f0-9]{8}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{4}-[a-f0-9]{12}$/i.test(src))return 'upload';
  throw new Error('Demo catalogue images must be public local assets or published local uploads; external URLs are not copied');
}
