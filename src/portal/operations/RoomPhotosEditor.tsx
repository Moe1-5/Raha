import { useState } from 'react';
import { api,type Hotel,type RoomType,type HotelPresentation } from '../api';
import { useLocale } from '../shared/Locale';
import { useAction } from '../shared/hooks';
import { Alert,Button } from '../shared/ui';
import { HotelImageUpload } from './HotelImageUpload';
import { PhotoCollectionEditor } from './PhotoCollectionEditor';
export function RoomPhotosEditor({hotel,room,token,onSaved}:{hotel:Hotel;room:RoomType;token:string;onSaved:()=>void}) {
  const {t}=useLocale(),action=useAction(),[photos,setPhotos]=useState<HotelPresentation['photos']>(room.photos||[]),[uploading,setUploading]=useState(false);
  return <details className="mt-3 rounded-2xl border border-coffee/10 p-4"><summary className="cursor-pointer font-bold text-teal">{t('صور نوع الغرفة','Room type photographs')} · {room.nameEn}</summary><form className="mt-4 grid gap-4" onSubmit={e=>{e.preventDefault();void action.run(async()=>{await api(`/v1/admin/room-types/${room.id}/photos`,{method:'PUT',token,body:{photos}});onSaved();},t('تم حفظ صور الغرفة','Room photographs saved'));}}>
    <Alert>{action.error}</Alert><Alert success>{action.notice}</Alert><fieldset disabled={action.busy} className="grid gap-4"><p className="text-sm">{t('أول صورة هي الغلاف. الصور لا تغيّر السعة أو السعر أو التوفر.','The first image is the cover. Photos do not change capacity, price or availability.')}</p>
    <HotelImageUpload hotel={hotel} token={token} selected={photos.map(p=>p.src)} onBusy={setUploading} onAdd={p=>setPhotos(v=>v.some(x=>x.src===p.src)||v.length>=24?v:[...v,{...p,label:[room.nameAr,room.nameEn,room.nameTr]}])}/>
    <PhotoCollectionEditor token={token} photos={photos} onChange={setPhotos}/><Button type="submit" disabled={uploading} busy={action.busy}>{t('حفظ صور الغرفة','Save room photographs')}</Button></fieldset>
  </form></details>;
}
