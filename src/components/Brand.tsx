import { useSiteMedia } from '../portal/shared/site-media';
import type { Language } from '../i18n';
import { useEffect, useState } from 'react';
interface BrandProps {
  light?: boolean;
  href?: string;
}

export function Brand({ light = false, href = '#top' }: BrandProps) {
  const media=useSiteMedia();
  const currentLanguage=()=> (['ar','en','tr'].includes(document.documentElement.lang)?document.documentElement.lang:'ar') as Language;
  const [language,setLanguage]=useState(currentLanguage);
  useEffect(()=>{const observer=new MutationObserver(()=>setLanguage(currentLanguage()));observer.observe(document.documentElement,{attributes:true,attributeFilter:['lang']});setLanguage(currentLanguage());return()=>observer.disconnect();},[]);
  const raha=media.image('brand-raha',language,'/assets/rihlat-al-raha-logo.jpeg'),rfm=media.image('brand-rfm',language,'/assets/rfm-group-logo.png');
  return (
    <a href={href} className="inline-flex shrink-0 items-center gap-2" aria-label="Rihlat Al Raha and RFM Group">
      {raha&&<span
        className={`block h-14 w-14 overflow-hidden rounded-2xl sm:h-16 sm:w-16 ${
          light ? "ring-1 ring-fawn/30" : "ring-1 ring-coffee/10"
        }`}
      >
        <img
          src={raha||undefined}
          alt={media.alt('brand-raha',language,'Rihlat Al Raha')}
          className="h-full w-full scale-[1.16] object-cover"
          width="1290"
          height="1290"
        />
      </span>}
      {rfm&&<span
        className={`grid h-14 w-14 place-items-center overflow-hidden rounded-2xl bg-white p-1.5 sm:h-16 sm:w-16 ${
          light ? "ring-1 ring-fawn/30" : "ring-1 ring-coffee/10"
        }`}
      >
        <img
          src={rfm||undefined}
          alt={media.alt('brand-rfm',language,'RFM Group')}
          className="h-full w-full object-contain"
          width="513"
          height="640"
        />
      </span>}
    </a>
  );
}
