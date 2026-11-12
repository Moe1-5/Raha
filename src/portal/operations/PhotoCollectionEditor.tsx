import { ArrowUp,ArrowDown,Trash2 } from 'lucide-react';
import { type HotelPresentation } from '../api';
import { HotelImage } from '../shared/HotelImage';
import { useLocale } from '../shared/Locale';
import { Button,Field,field } from '../shared/ui';
import type { Language } from '../../i18n';
export function PhotoCollectionEditor({photos,token,onChange,captionLanguage}:{photos:HotelPresentation['photos'];token:string;onChange:(value:HotelPresentation['photos'])=>void;captionLanguage?:Language}) {
  const {t}=useLocale();
  const move=(index:number,delta:number)=>{const next=[...photos];[next[index],next[index+delta]]=[next[index+delta],next[index]];onChange(next);};
  return <div className="grid gap-4">{photos.map((photo,index)=><article key={photo.src} className="grid gap-3 rounded-2xl border border-coffee/10 p-4">
    <div className="flex flex-wrap items-center gap-2"><HotelImage src={photo.src} token={token} alt={photo.label[1]} className="h-24 w-36 rounded-xl object-contain"/><strong>{index+1}</strong><Button variant="secondary" disabled={!index} onClick={()=>move(index,-1)} aria-label={t('تحريك للأعلى','Move earlier')}><ArrowUp size={16}/></Button><Button variant="secondary" disabled={index===photos.length-1} onClick={()=>move(index,1)} aria-label={t('تحريك للأسفل','Move later')}><ArrowDown size={16}/></Button><Button variant="secondary" onClick={()=>onChange(photos.filter((_,i)=>i!==index))}><Trash2 size={16}/>{t('إزالة من العرض','Remove from display')}</Button></div>
    <div className={`grid gap-3 ${captionLanguage?'':'lg:grid-cols-3'}`}>{photo.label.map((label,i)=>!captionLanguage||i==={ar:0,en:1,tr:2}[captionLanguage]?<Field key={i} label={[t('وصف الصورة بالعربية','Arabic image description'),t('بالإنجليزية','English'),t('بالتركية','Turkish')][i]}><input required maxLength={150} className={field} dir={i===0?'rtl':'ltr'} value={label} onChange={e=>onChange(photos.map((p,n)=>n===index?{...p,label:p.label.map((l,k)=>k===i?e.target.value:l) as typeof p.label}:p))}/></Field>:null)}</div>
  </article>)}</div>;
}
