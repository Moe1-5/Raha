import { useRef, useState } from 'react';
import { UploadCloud, Plus } from 'lucide-react';
import { api, type Hotel, type LocalizedText } from '../api';
import { useAction, useResource } from '../shared/hooks';
import { useLocale } from '../shared/Locale';
import { HotelImage } from '../shared/HotelImage';
import { Alert, Button } from '../shared/ui';

type UploadedImage = {id:string;src:string;width:number;height:number;byteSize:number};
export function HotelImageUpload({hotel,token,selected,onAdd,onBusy}:{hotel:Hotel;token:string;selected:string[];onAdd:(photo:{src:string;label:LocalizedText})=>void;onBusy:(busy:boolean)=>void}) {
  const {t} = useLocale(), action = useAction(), input = useRef<HTMLInputElement>(null);
  const [dragging,setDragging] = useState(false), [progress,setProgress] = useState(''), [open,setOpen] = useState(false), [visible,setVisible] = useState(12);
  const library = useResource<{images:UploadedImage[]}>(`/v1/admin/hotels/${hotel.id}/images`,token);
  const add = (src:string)=>onAdd({src,label:[hotel.nameAr,hotel.nameEn,hotel.nameTr]});
  async function upload(files:File[]) {
    if (!files.length || action.busy || action.retryAfter) return;
    await action.run(async()=>{
      if (files.length > 24-selected.length) throw new Error(t('المعرض يستوعب ٢٤ صورة فقط. أزل صورًا أو اختر عددًا أقل.','The gallery holds 24 images. Remove photos or select fewer files.'));
      for (const file of files) {
        if (file.size > 5*1024*1024 || !file.size) throw new Error('Image must be no larger than 5 MB');
        if (!['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('Upload a valid non-animated JPEG, PNG or WebP image (up to 20 megapixels)');
      }
      onBusy(true);
      try {
        const added = new Set(selected);
        for (const [index,file] of files.entries()) {
          setProgress(`${index+1} / ${files.length}`);
          const image = await api<UploadedImage>(`/v1/admin/hotels/${hotel.id}/images`,{method:'POST',token,upload:file});
          if (!added.has(image.src)) {add(image.src);added.add(image.src);}
          library.refresh();
        }
      } finally {onBusy(false);setProgress('');}
    },t('تم رفع الصور. احفظ محتوى الفندق لنشر تغييرات المعرض.','Images uploaded. Save hotel content to publish gallery changes.'));
    if (input.current) input.current.value='';
  }
  return <div className="grid gap-3">
    <Alert>{action.error || library.error}</Alert><Alert success>{action.notice}</Alert>
    <div onDragOver={event=>{event.preventDefault();if(!action.busy)setDragging(true);}} onDragLeave={()=>setDragging(false)} onDrop={event=>{event.preventDefault();setDragging(false);void upload(Array.from(event.dataTransfer.files));}}
      className={`grid justify-items-center gap-3 rounded-3xl border-2 border-dashed p-6 text-center transition-colors ${dragging?'border-teal bg-fawn-soft':'border-teal/30 bg-paper'}`}>
      <UploadCloud size={36} className="text-teal"/>
      <strong>{t('اسحب صور الفندق وأفلتها هنا','Drag and drop hotel images here')}</strong>
      <p className="text-sm text-coffee/70">{t('JPEG، PNG، WebP · حتى ٥ ميغابايت للصورة · ٢٤ صورة في المعرض','JPEG, PNG, WebP · up to 5 MB per image · 24 gallery images')}</p>
      <input ref={input} type="file" accept="image/jpeg,image/png,image/webp" multiple className="sr-only" tabIndex={-1} aria-label={t('اختيار صور الفندق','Choose hotel images')} onChange={event=>void upload(Array.from(event.target.files || []))}/>
      <Button disabled={selected.length>=24 || !!action.retryAfter} busy={action.busy} onClick={()=>input.current?.click()}>{t('اختيار صور من الجهاز','Choose images from device')}</Button>
      {progress && <p role="status" aria-live="polite" dir="ltr">{progress}</p>}
      <p className="text-xs text-coffee/60">{t('تُحفظ الملفات فور رفعها. لا تظهر للعملاء إلا بعد حفظ المعرض وإظهار الفندق.','Files are stored on upload. Customers see them only after saving the gallery and publishing the hotel.')}</p>
    </div>
    <details onToggle={event=>setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer font-bold text-teal">{t('الصور المرفوعة لهذا الفندق','Uploaded images for this hotel')} ({library.data?.images.length || 0})</summary>
      {open && <><div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">{(library.data?.images || []).slice(0,visible).map(image=><button type="button" key={image.id} disabled={selected.includes(image.src) || selected.length>=24 || action.busy} className="overflow-hidden rounded-xl border border-coffee/10 disabled:opacity-40" onClick={()=>add(image.src)}>
        <HotelImage src={image.src} token={token} alt={t('صورة الفندق المرفوعة','Uploaded hotel image')} className="aspect-[3/2] w-full object-cover"/>
        <span className="flex items-center justify-center gap-2 p-2 text-xs"><Plus size={14}/>{selected.includes(image.src)?t('في المعرض','In gallery'):t('إضافة للمعرض','Add to gallery')}</span>
      </button>)}</div>{(library.data?.images.length || 0)>visible && <Button variant="secondary" onClick={()=>setVisible(v=>v+12)}>{t('عرض المزيد','Show more')}</Button>}</>}
    </details>
  </div>;
}
