import { useCallback,useEffect,useState } from 'react';
import { api,type Hotel,type HotelPresentation } from '../api';
import { useLocale } from '../shared/Locale';
import { useResource,useAction } from '../shared/hooks';
import { siteArtworkPositions,hotelArtworkPositions,upsertMediaEntry,type MediaPosition,type MediaEntry,defaultSiteImages,mediaImageLimit,isOptionalMediaPosition } from '../shared/site-media';
import { MarketingImageSlider } from '../../components/MarketingImageSlider';
import { HotelImage } from '../shared/HotelImage';
import { Alert,Button,Field,Panel,field } from '../shared/ui';
import { Confirmation } from '../shared/inputs';
import { HotelImageUpload } from './HotelImageUpload';
import { PhotoCollectionEditor } from './PhotoCollectionEditor';
import type { Language } from '../../i18n';

type EditorStatus={dirty:boolean;busy:boolean};
const displayLanguages=['ar','en','tr'] as const;
const languageNames={ar:'العربية',en:'English',tr:'Türkçe'};

export function MediaLanguageEditor({token,position,language,entries,loaded,onSaved,onStatus}:{token:string;position:MediaPosition;language:Language;entries:MediaEntry[];loaded:boolean;onSaved:(entry:MediaEntry)=>void;onStatus:(language:Language,status:EditorStatus)=>void}) {
  const {t}=useLocale(),action=useAction(),slot=position[0],maximum=mediaImageLimit(slot);
  const defaults=()=>defaultSiteImages(slot,language).map(src=>({src,label:[position[1],position[2],position[2]] as [string,string,string]}));
  const [photos,setPhotos]=useState<HotelPresentation['photos']>(()=>entries.find(e=>e.slot===slot&&e.language===language)?.photos||defaults()),[dirty,setDirty]=useState(false),[uploading,setUploading]=useState(false);
  useEffect(()=>{
    if(!loaded||dirty||uploading||action.busy)return;
    const saved=entries.find(entry=>entry.slot===slot&&entry.language===language);
    setPhotos(saved?saved.photos:defaults());
  },[entries,loaded,dirty,uploading,action.busy,slot,language]);
  useEffect(()=>onStatus(language,{dirty,busy:uploading||action.busy}),[language,dirty,uploading,action.busy,onStatus]);
  const change=(value:HotelPresentation['photos'])=>{setDirty(true);setPhotos(value);};
  const placeholder:Hotel={id:'site',slug:'site',city:'',nameAr:position[1],nameEn:position[2],nameTr:position[2]};
  return <section data-media-language={language} aria-label={languageNames[language]} className="min-w-0 rounded-3xl border border-coffee/10 bg-paper p-4">
    <h3 className="mb-3 text-lg font-black text-teal">{languageNames[language]}</h3>
    <Alert>{action.error}</Alert><Alert success>{action.notice}</Alert>
    {isOptionalMediaPosition(slot)&&<p className="mb-4 text-xs leading-6 text-coffee/65">{t('قسم اختياري لكل لغة: حفظ صور يُظهره في هذه اللغة، وحفظ معرض فارغ يُخفيه. اللغات الأخرى لا تتغير.','Optional for each language: publishing images shows it in this language; publishing an empty gallery hides it. Other languages stay unchanged.')}</p>}
    <form onSubmit={event=>{event.preventDefault();void action.run(async()=>{
      const saved=await api<MediaEntry>('/v1/admin/site-media/'+slot+'/'+language,{method:'PUT',token,body:{photos}});
      onSaved(saved);setDirty(false);window.dispatchEvent(new Event('raha-media-changed'));
    },t('تم نشر صور هذه اللغة.','Images published for this language.'));}}>
      <fieldset disabled={!loaded||action.busy||uploading} className="grid min-w-0 gap-4">
        <HotelImageUpload hotel={placeholder} token={token} uploadPath="/v1/admin/site-images" libraryPath="/v1/admin/site-images" maxPhotos={maximum}
          disabled={!loaded||action.busy||uploading} inputLabel={languageNames[language]+' — '+t('اختيار الصور','Choose images')}
          title={t('اسحب صور هذه اللغة وأفلتها هنا','Drop images for this language here')} selected={photos.map(p=>p.src)} onBusy={setUploading}
          onAdd={photo=>{setDirty(true);setPhotos(current=>maximum===1?[photo]:current.some(p=>p.src===photo.src)||current.length>=maximum?current:[...current,photo]);}}/>
        <PhotoCollectionEditor photos={photos} token={token} onChange={change} captionLanguage={language}/>
        {slot==='hero-background'&&<div className="grid gap-3"><div data-background-preview className="aspect-[4/3] w-full overflow-hidden rounded-2xl bg-fawn-soft/70">{photos[0]&&<HotelImage src={photos[0].src} token={token} alt={t('معاينة الخلفية','Background preview')} className="h-full w-full object-cover object-center"/>}</div><Button variant="secondary" onClick={()=>change([])}>{t('استخدام الخلفية البيج','Use beige background')}</Button></div>}
        <p className="text-xs font-bold leading-6 text-teal">{maximum>1?t('صورة واحدة ثابتة؛ عدة صور تتغير كل 5 ثوان بالترتيب.','One image stays still; multiple images rotate every 5 seconds in order.'):t('صورة واحدة لهذا الموضع.','One image for this position.')} ({photos.length} / {maximum})</p>
        {maximum>1&&photos.length>0&&<details><summary className="cursor-pointer text-sm font-bold text-teal">{t('معاينة قبل النشر','Preview before publishing')}</summary><div className="mt-3"><MarketingImageSlider slides={photos.map(p=>({src:p.src,label:p.label[{ar:0,en:1,tr:2}[language]]}))} language={language} token={token}/></div></details>}
        {slot!=='hero-background'&&<Button variant="secondary" onClick={()=>change(defaults())}>{t('استخدام الصور الافتراضية','Use built-in defaults')}</Button>}
        {isOptionalMediaPosition(slot)&&<Button variant="secondary" disabled={!photos.length} onClick={()=>change([])}>{t('إخفاء هذا القسم لهذه اللغة','Hide this section for this language')}</Button>}
        <p className="text-xs leading-6 text-coffee/65">{slot==='hero-background'?t('احفظ دون صورة لاستعادة البيج. تبقى الملفات في المكتبة.','Save without an image to restore beige. Files stay in the library.'):t('الحفظ دون صور يخفي هذا الموضع لهذه اللغة فقط، دون حذف الملفات.','Saving no images hides this position for this language only, without deleting files.')}</p>
        <Button type="submit" disabled={!dirty} busy={action.busy}>{t('حفظ ونشر','Save & publish')+' — '+languageNames[language]}</Button>
      </fieldset>
    </form>
  </section>;
}

function MediaPositionEditor({token,positions,title,subtitle}:{token:string;positions:MediaPosition[];title:string;subtitle:string}) {
  const {t}=useLocale(),data=useResource<{media:MediaEntry[]}>('/v1/site-media');
  const [slot,setSlot]=useState(positions[0][0]),[entries,setEntries]=useState<MediaEntry[]|null>(null),[status,setStatus]=useState<Partial<Record<Language,EditorStatus>>>({});
  const [pendingSlot,setPendingSlot]=useState<string|null>(null);
  useEffect(()=>{if(data.data)setEntries(data.data.media);},[data.data]);
  const position=positions.find(p=>p[0]===slot)||positions[0];
  const onStatus=useCallback((language:Language,value:EditorStatus)=>setStatus(current=>({...current,[language]:value})),[]);
  const busy=Object.values(status).some(s=>s?.busy);
  const onSaved=(saved:MediaEntry)=>{
    setEntries(current=>upsertMediaEntry(current||[],saved));
    data.refresh();
  };
  return <Panel title={title} subtitle={subtitle}>
    <Alert>{data.error}</Alert>
    <div className="mb-5 max-w-xl"><Field label={t('موضع الصورة','Image position')}><select className={field} value={slot} disabled={busy} onChange={event=>{
      if(Object.values(status).some(s=>s?.dirty)){setPendingSlot(event.target.value);return;}
      setStatus({});setSlot(event.target.value);
    }}>{positions.map(p=><option key={p[0]} value={p[0]}>{t(p[1],p[2])}</option>)}</select></Field></div>
    {pendingSlot && <Confirmation title={t('تجاهل التغييرات؟','Discard changes?','Değişiklikler silinsin mi?')} busy={busy}
      confirmLabel={t('تجاهل التغييرات والمتابعة','Discard and continue','Sil ve devam et')}
      cancelLabel={t('متابعة التعديل','Keep editing','Düzenlemeye devam et')}
      onCancel={()=>setPendingSlot(null)} onConfirm={()=>{setStatus({});setSlot(pendingSlot);setPendingSlot(null);}}>
      {t('تجاهل التعديلات غير المحفوظة في اللغات الثلاث؟','Discard unsaved changes across the three languages?','Üç dildeki kaydedilmemiş değişiklikler silinsin mi?')}
    </Confirmation>}
    <p className="mb-4 text-sm text-coffee/65">{t('ثلاثة معارض مستقلة: ارفع واحفظ صور كل لغة في عمودها. حفظ لغة لا يغير صور اللغات الأخرى.','Three independent galleries: upload and save each language in its own column. Saving one language does not change the others.')}</p>
    {slot==='hero-background'&&<p className="mb-4 text-sm text-teal">{t('خلفية ثابتة خلف صورة القسم الرئيسي، مستقلة عن العرض المتحرك. تُقص الصورة لتملأ المساحة؛ دون صورة تبقى الخلفية بيج.','A static background behind the hero poster, separate from the slideshow. Images crop to fill; without an image, the background stays beige.')}</p>}
    <div className="grid items-start gap-4 xl:grid-cols-3">{displayLanguages.map(language=><MediaLanguageEditor key={slot+':'+language} token={token} position={position} language={language} entries={entries||[]} loaded={entries!==null} onSaved={onSaved} onStatus={onStatus}/>)}</div>
  </Panel>;
}

export function SiteMedia({token}:{token:string}) {
  const {t}=useLocale();
  return <MediaPositionEditor token={token} positions={siteArtworkPositions} title={t('صور الموقع والعروض','Website images & offers')} subtitle={t('صور الموقع العامة فقط: الرئيسية والخلفية والشعارات والعروض والخدمات. صور الفنادق والغرف وصورها التسويقية تُدار من الفنادق والغرف.','Site-wide artwork only: hero, background, branding, offers and services. Hotel and room photographs and hotel-specific homepage artwork are managed in Hotels & rooms.')}/>;
}

export function HotelMarketingMedia({hotel,token}:{hotel:Hotel;token:string}) {
  const {t}=useLocale(),positions=hotelArtworkPositions(hotel.slug);
  if(!positions.length)return null;
  return <details className="rounded-3xl border border-coffee/10 bg-paper p-4"><summary className="cursor-pointer font-bold text-teal">{t('صور هذا الفندق في الرئيسية (اختياري)','This hotel’s homepage artwork (optional)')}</summary><div className="mt-4"><MediaPositionEditor key={hotel.id} token={token} positions={positions} title={t('صور الفندق التسويقية في الرئيسية','Hotel homepage artwork')} subtitle={t('غلاف البطاقة وصور التفاصيل في الرئيسية فقط. الصور العادية وأنواع الغرف في معارض الفندق والغرف أعلاه. الاختيارات الحالية محفوظة، وتستخدم مكتبة صور الموقع لهذه المواضع.','Homepage card and highlight overrides only. Regular photographs and room types use the property galleries above. Existing selections are retained; these artwork positions use the site image library.')}/></div></details>;
}
