import { useState, type FormEvent } from 'react';
import { ArrowDown, ArrowUp, Plus, Trash2 } from 'lucide-react';
import { api, type Hotel, type HotelPresentation, type LocalizedText } from '../api';
import { resolveHotelContent, hotelContent } from '../customer/hotel-content';
import { HotelGallery } from '../customer/HotelGallery';
import { useAction } from '../shared/hooks';
import { useLocale } from '../shared/Locale';
import { GrowingTextarea } from '../shared/inputs';
import { Alert, Button, Field, Panel, field } from '../shared/ui';
import { HotelImageUpload } from './HotelImageUpload';
import { HotelImage } from '../shared/HotelImage';

const blankText = (): LocalizedText => ['', '', ''];
function Labels({ value, onChange, long = false }: { value: LocalizedText; onChange: (value: LocalizedText) => void; long?: boolean }) {
  const { t } = useLocale();
  return <div className="grid gap-3 lg:grid-cols-3">{value.map((text, index) => <Field key={index} label={[t('العربية', 'Arabic'), t('الإنجليزية', 'English'), t('التركية', 'Turkish')][index]}>
    {long ? <GrowingTextarea className={field} dir={index === 0 ? 'rtl' : 'ltr'} maxLength={6000} value={text} onChange={e => onChange(value.map((v, i) => i === index ? e.target.value : v) as LocalizedText)} /> : <input className={field} required dir={index === 0 ? 'rtl' : 'ltr'} maxLength={150} value={text} onChange={e => onChange(value.map((v, i) => i === index ? e.target.value : v) as LocalizedText)} />}
  </Field>)}</div>;
}
export function HotelContentEditor({ hotel, token, onSaved }: { hotel: Hotel; token: string; onSaved: () => void }) {
  const initial = resolveHotelContent(hotel), { t } = useLocale(), action = useAction();
  const [value, setValue] = useState<HotelPresentation>(() => ({ description: [...initial.description], amenities: initial.amenities.map(a => [...a]), photos: initial.photos.map(p => ({ ...p, label: [...p.label] })) }));
  const [preview, setPreview] = useState(false), [uploading,setUploading] = useState(false);
  function move(index: number, direction: number) {
    setValue(current => { const photos = [...current.photos]; [photos[index], photos[index + direction]] = [photos[index + direction], photos[index]]; return { ...current, photos }; });
  }
  async function save(event: FormEvent) {
    event.preventDefault();
    await action.run(async () => { await api(`/v1/admin/hotels/${hotel.id}/content`, { method: 'PUT', token, body: value }); onSaved(); }, t('تم حفظ وصف الفندق والصور والخدمات.', 'Hotel descriptions, photos and amenities saved.'));
  }
  return <Panel title={t('صور الفندق والوصف والخدمات', 'Hotel photos, descriptions & amenities')} subtitle={t('الصور لعرض الفندق وليست ضمانًا لنوع الغرفة المحجوزة. أول صورة هي غلاف البطاقة. الحفظ لا يفعّل الحجوزات.', 'Photos illustrate the property, not a guaranteed booked room. The first photo is the card cover. Saving does not enable booking.')}>
    <Alert>{action.error}</Alert><Alert success>{action.notice}</Alert>
    <form onSubmit={save}><fieldset disabled={action.busy || uploading} className="grid gap-6">
      <section><h3 className="mb-3 font-bold">{t('وصف الفندق', 'Hotel description')}</h3><Labels value={value.description} long onChange={description => setValue(v => ({ ...v, description }))} /></section>
      <section className="grid gap-4"><h3 className="font-bold">{t('الخدمات والمرافق', 'Amenities & facilities')}</h3>
        {value.amenities.map((amenity, index) => <div className="rounded-2xl border border-coffee/10 p-4" key={index}><Labels value={amenity} onChange={updated => setValue(v => ({ ...v, amenities: v.amenities.map((a, i) => i === index ? updated : a) }))} /><Button variant="secondary" className="mt-3" onClick={() => setValue(v => ({ ...v, amenities: v.amenities.filter((_, i) => i !== index) }))}><Trash2 size={16} />{t('إزالة الخدمة', 'Remove amenity')}</Button></div>)}
        <Button variant="secondary" disabled={value.amenities.length >= 30} onClick={() => setValue(v => ({ ...v, amenities: [...v.amenities, blankText()] }))}><Plus size={16} />{t('إضافة خدمة', 'Add amenity')}</Button>
      </section>
      <section className="grid gap-4"><h3 className="font-bold">{t('معرض الصور (حتى 24 صورة مختلفة)', 'Gallery (up to 24 distinct images)')}</h3>
        <HotelImageUpload hotel={hotel} token={token} selected={value.photos.map(p=>p.src)} onBusy={setUploading} onAdd={photo=>setValue(v=>v.photos.some(p=>p.src===photo.src)||v.photos.length>=24?v:{...v,photos:[...v.photos,photo]})}/>
        {value.photos.map((photo, index) => <article key={`${index}:${photo.src}`} className="rounded-2xl border border-coffee/10 p-4">
          <div className="mb-4 flex flex-wrap items-center gap-3"><HotelImage token={token} src={photo.src} alt={photo.label[1]} width={180} height={120} className="h-24 w-36 rounded-xl bg-fawn-soft object-cover" /><strong>{index === 0 ? t('صورة الغلاف', 'Cover image') : `${index + 1}`}</strong><div className="flex gap-2">
            <Button variant="secondary" disabled={index === 0} onClick={() => move(index, -1)} aria-label={t('تحريك الصورة للأعلى', 'Move image earlier')}><ArrowUp size={16} /></Button>
            <Button variant="secondary" disabled={index === value.photos.length - 1} onClick={() => move(index, 1)} aria-label={t('تحريك الصورة للأسفل', 'Move image later')}><ArrowDown size={16} /></Button>
            <Button variant="secondary" onClick={() => setValue(v => ({ ...v, photos: v.photos.filter((_, i) => i !== index) }))} aria-label={t('إزالة الصورة', 'Remove image')}><Trash2 size={16} /></Button>
          </div></div>
          <Labels value={photo.label} onChange={label => setValue(v => ({ ...v, photos: v.photos.map((p, i) => i === index ? { ...p, label } : p) }))} />
        </article>)}
        <details><summary className="cursor-pointer font-bold text-teal">{t('اختيار صور من مكتبة الفندق الحالية', 'Choose from existing property photographs')}</summary><div className="mt-4 grid grid-cols-2 gap-3 sm:grid-cols-3">{(hotelContent.find(h => h.slug === hotel.slug)?.photos || []).map(photo => <button key={photo.src} type="button" disabled={value.photos.some(p => p.src === photo.src) || value.photos.length >= 24} className="overflow-hidden rounded-xl border border-coffee/10 disabled:opacity-40" onClick={() => setValue(v => ({ ...v, photos: [...v.photos, { ...photo, label: [...photo.label] }] }))}><img src={photo.src} alt={photo.label[1]} loading="lazy" width={240} height={160} className="aspect-[3/2] w-full object-cover" /><span className="block p-2 text-xs">{t(...photo.label)}</span></button>)}</div></details>
      </section>
      <div className="flex flex-wrap gap-3"><Button type="submit" busy={action.busy}>{t('حفظ محتوى الفندق', 'Save hotel content')}</Button><Button variant="secondary" onClick={() => setPreview(!preview)}>{preview ? t('إخفاء المعاينة', 'Hide preview') : t('معاينة المعرض', 'Preview gallery')}</Button></div>
    </fieldset></form>
    {preview && <div className="mt-6"><HotelGallery token={token} content={{ ...hotel, ...value }} /></div>}
  </Panel>;
}
