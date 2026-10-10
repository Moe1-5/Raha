import { useEffect, useState, type ImgHTMLAttributes } from 'react';
import { BedDouble } from 'lucide-react';
import { hotelImageSrc } from '../api';
import { useLocale } from './Locale';

/** Draft images use an Authorization header, never session tokens in URLs. */
export function HotelImage({ src = '', token, ...props }: ImgHTMLAttributes<HTMLImageElement> & { token?: string }) {
  const protectedImage = !!token && src.startsWith('/v1/hotel-images/');
  const [loaded, setLoaded] = useState<{src:string;token:string;url:string} | null>(null);
  const [failed, setFailed] = useState(false), {t} = useLocale();
  useEffect(()=>{
    setFailed(false);
    if (!protectedImage) return;
    const controller = new AbortController(); let objectUrl:string | undefined, active=true;
    const timeout = window.setTimeout(()=>controller.abort(),20000);
    fetch(hotelImageSrc(src),{headers:{Authorization:`Bearer ${token}`},signal:controller.signal,cache:'no-store'})
      .then(async response=>{if (!response.ok) throw new Error('Image unavailable'); return response.blob();})
      .then(blob=>{
        if (controller.signal.aborted) return;
        objectUrl = URL.createObjectURL(blob); setLoaded({src,token:token!,url:objectUrl});
      }).catch(()=>{if (active) setFailed(true);})
      .finally(()=>clearTimeout(timeout));
    return ()=>{active=false;controller.abort();clearTimeout(timeout);if(objectUrl) URL.revokeObjectURL(objectUrl);};
  },[src,token,protectedImage]);
  if (failed) return <div role="img" aria-label={props.alt} className={`${props.className || ''} grid place-items-center bg-fawn-soft p-3 text-olive`}><BedDouble size={24}/><span className="text-xs">{t('تعذر تحميل الصورة','Image unavailable')}</span></div>;
  const resolved = protectedImage ? (loaded?.src === src && loaded.token === token ? loaded.url : undefined) : hotelImageSrc(src);
  return <img {...props} src={resolved} referrerPolicy="no-referrer" onError={()=>setFailed(true)} />;
}
