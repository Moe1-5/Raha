import { useId } from 'react';
import { useGallery } from '../portal/customer/use-gallery';
import { HotelImage } from '../portal/shared/HotelImage';
import { SLIDE_INTERVAL_MS } from '../portal/shared/site-media';
import type { Language } from '../i18n';

export type MarketingSlide={src:string;label:string};
export const seasonCopy={ar:'نستقبل طلباتكم طوال الموسم',en:'Welcoming reservations throughout the season',tr:'Sezon boyu taleplerinizi bekliyoruz'};
export function MarketingImageSlider({slides,language,token,footer=false}:{slides:MarketingSlide[];language:Language;token?:string;footer?:boolean}) {
  const gallery=useGallery(slides.length,JSON.stringify(slides),SLIDE_INTERVAL_MS),id=useId();
  if(!slides.length)return null;
  const active=gallery.selected%slides.length;
  const nearby=new Set([active,(active+1)%slides.length,(active-1+slides.length)%slides.length]);
  return <figure ref={gallery.container} data-marketing-slider data-active-slide={active} className="min-w-0"
    onPointerEnter={e=>{if(e.pointerType==='mouse')gallery.setHovering(true);}} onPointerLeave={()=>gallery.setHovering(false)}
    onFocusCapture={()=>gallery.setFocused(true)} onBlurCapture={e=>{if(!e.currentTarget.contains(e.relatedTarget))gallery.setFocused(false);}}>
    <div className="relative grid overflow-hidden rounded-2xl focus-visible:outline focus-visible:outline-2 focus-visible:outline-fawn" tabIndex={slides.length>1?0:undefined} aria-describedby={slides.length>1?id:undefined}>
      {slides.map((slide,index)=>nearby.has(index)&&<HotelImage key={slide.src} token={token} src={slide.src} alt={slide.label} aria-hidden={index!==active} width={1080} height={1440}
        className={`col-start-1 row-start-1 aspect-[3/4] w-full object-contain ${slides.length>1?'transition-opacity duration-700 motion-reduce:transition-none':''} ${index===active?'opacity-100':'opacity-0'}`}/>) }
    </div>
    {slides.length>1&&<p id={id} className="sr-only">{language==='ar'?'تتغير الصور كل خمس ثوان. مرر المؤشر أو ركّز على الصورة لإيقافها مؤقتًا.':language==='tr'?'Görseller her beş saniyede değişir. Duraklatmak için görsele odaklanın veya üzerine gelin.':'Images change every five seconds. Hover or focus the image to pause.'}</p>}
    {footer&&<figcaption className="mt-2 flex flex-wrap items-center justify-between gap-2 rounded-2xl bg-coffee-deep/90 px-4 py-3 text-white"><span className="text-xs leading-5 text-white/70">{seasonCopy[language]}</span><strong className="text-sm leading-6">{slides[active].label}</strong></figcaption>}
  </figure>;
}
