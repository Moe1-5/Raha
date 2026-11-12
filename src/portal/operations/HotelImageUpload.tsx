import { useRef, useState } from 'react';
import { UploadCloud, Plus, RefreshCw } from 'lucide-react';
import { api, type Hotel, type LocalizedText } from '../api';
import { useAction, useResource } from '../shared/hooks';
import { useLocale } from '../shared/Locale';
import { HotelImage } from '../shared/HotelImage';
import { Alert, Button } from '../shared/ui';

type UploadedImage = {id:string;src:string;width:number;height:number;byteSize:number};
export function HotelImageUpload({hotel,token,selected,onAdd,onBusy,uploadPath,libraryPath,maxPhotos=24,title,disabled=false,inputLabel}:{hotel:Hotel;token:string;selected:string[];onAdd:(photo:{src:string;label:LocalizedText})=>void;onBusy:(busy:boolean)=>void;uploadPath?:string;libraryPath?:string;maxPhotos?:number;title?:string;disabled?:boolean;inputLabel?:string}) {
  const {t} = useLocale(), action = useAction(), input = useRef<HTMLInputElement>(null);
  const [dragging,setDragging] = useState(false), [progress,setProgress] = useState(''), [open,setOpen] = useState(false), [visible,setVisible] = useState(12);
  const library = useResource<{images:UploadedImage[]}>(libraryPath||`/v1/admin/hotels/${hotel.id}/images`,token);
  const add = (src:string)=>onAdd({src,label:[hotel.nameAr,hotel.nameEn,hotel.nameTr]});
  async function upload(files:File[]) {
    if (disabled || !files.length || action.busy || action.retryAfter) return;
    await action.run(async()=>{
      if (files.length > (maxPhotos===1?1:maxPhotos-selected.length)) throw new Error(t('اختر صورًا ضمن الحد المتاح للمعرض.','Choose images within the available gallery limit.'));
      for (const file of files) {
        if (file.size > 5*1024*1024 || !file.size) throw new Error('Image must be no larger than 5 MB');
        if (!['image/jpeg','image/png','image/webp'].includes(file.type)) throw new Error('Upload a valid non-animated JPEG, PNG or WebP image (up to 20 megapixels)');
      }
      onBusy(true);
      try {
        const added = new Set(selected);
        for (const [index,file] of files.entries()) {
          setProgress(`${index+1} / ${files.length}`);
          const image = await api<UploadedImage>(uploadPath||`/v1/admin/hotels/${hotel.id}/images`,{method:'POST',token,upload:file});
          if (!added.has(image.src)) {add(image.src);added.add(image.src);}
          library.refresh();
        }
      } finally {onBusy(false);setProgress('');}
    },t('تم رفع الصور. احفظ المعرض لنشر التغييرات.','Images uploaded. Save the gallery to publish changes.'));
    if (input.current) input.current.value='';
  }
  return <div className="grid gap-3">
    <Alert>{action.error || library.error}</Alert><Alert success>{action.notice}</Alert>
    <div onDragOver={event=>{event.preventDefault();if(!disabled&&!action.busy)setDragging(true);}} onDragLeave={()=>setDragging(false)} onDrop={event=>{event.preventDefault();setDragging(false);void upload(Array.from(event.dataTransfer.files));}}
      className={`grid justify-items-center gap-3 rounded-3xl border-2 border-dashed p-6 text-center transition-colors ${dragging?'border-teal bg-fawn-soft':'border-teal/30 bg-paper'}`}>
      <UploadCloud size={36} className="text-teal"/>
      <strong>{title||t('اسحب صور الفندق وأفلتها هنا','Drag and drop hotel images here')}</strong>
      <p className="text-sm text-coffee/70">JPEG, PNG, WebP · {t('حتى ٥ ميغابايت للصورة','up to 5 MB per image')} · {maxPhotos}</p>
      <input ref={input} type="file" disabled={disabled} accept="image/jpeg,image/png,image/webp" multiple={maxPhotos!==1} className="sr-only" tabIndex={-1} aria-label={inputLabel||t('اختيار الصور','Choose images')} onChange={event=>void upload(Array.from(event.target.files || []))}/>
      <Button disabled={disabled||(maxPhotos!==1&&selected.length>=maxPhotos) || !!action.retryAfter} busy={action.busy} onClick={()=>input.current?.click()}>{maxPhotos===1?t('اختيار / استبدال الصورة','Choose / replace image'):t('اختيار صور من الجهاز','Choose images from device')}</Button>
      {progress && <p role="status" aria-live="polite" dir="ltr">{progress}</p>}
      <p className="text-xs text-coffee/60">{t('تُحفظ الملفات فور رفعها. لا تظهر للعملاء إلا بعد حفظ المعرض ونشره.','Files are stored on upload. Customers see them only after saving and publishing the gallery.')}</p>
    </div>
    <details onToggle={event=>setOpen(event.currentTarget.open)}>
      <summary className="cursor-pointer font-bold text-teal">{t('مكتبة الصور المرفوعة','Uploaded image library')} ({library.loading?t('جارٍ التحميل','Loading'):library.data?.images.length || 0})</summary>
      {open&&!library.loading&&!library.error&&!library.data?.images.length&&<p className="mt-3 text-sm text-coffee/65">{t('لا توجد ملفات مرفوعة بعد. الصور الافتراضية لا تُحسب ضمن المكتبة. اسحب صورًا من جهازك أعلاه، ثم احفظ المعرض لنشرها.','No uploads yet. Built-in images are not library uploads. Drop images from your device above, then save the gallery to publish them.')}</p>}
      {open&&<Button variant="secondary" disabled={disabled||action.busy||library.loading} onClick={library.refresh} className="mt-3"><RefreshCw size={14}/>{t('تحديث المكتبة','Refresh library')}</Button>}
      {open && <><div className="mt-3 grid grid-cols-2 gap-3 sm:grid-cols-3">{(library.data?.images || []).slice(0,visible).map(image=><button type="button" key={image.id} disabled={disabled||selected.includes(image.src) || (maxPhotos!==1&&selected.length>=maxPhotos) || action.busy} className="overflow-hidden rounded-xl border border-coffee/10 disabled:opacity-40" onClick={()=>add(image.src)}>
        <HotelImage src={image.src} token={token} alt={t('صورة مرفوعة','Uploaded image')} className="aspect-[3/2] w-full object-cover"/>
        <span className="flex items-center justify-center gap-2 p-2 text-xs"><Plus size={14}/>{selected.includes(image.src)?t('في المعرض','In gallery'):t('إضافة للمعرض','Add to gallery')}</span>
      </button>)}</div>{(library.data?.images.length || 0)>visible && <Button variant="secondary" onClick={()=>setVisible(v=>v+12)}>{t('عرض المزيد','Show more')}</Button>}</>}
    </details>
  </div>;
}
