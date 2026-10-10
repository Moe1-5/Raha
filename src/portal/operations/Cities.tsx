import {useState,type FormEvent} from 'react';
import {Plus} from 'lucide-react';
import {api,type City} from '../api';
import {useLocale} from '../shared/Locale';
import {useAction} from '../shared/hooks';
import {Alert,Button,Field,Panel,field} from '../shared/ui';

export function citySlug(name:string){return name.normalize('NFKD').replace(/[\u0300-\u036f]/g,'').toLowerCase().trim().replace(/[^a-z0-9]+/g,'-').replace(/^-+|-+$/g,'').slice(0,80).replace(/-$/,'');}
export function CitySelect({cities,value,onChange,loading=false}:{cities:City[];value:string;onChange:(city:string)=>void;loading?:boolean}){
  const {t}=useLocale();
  return <Field label={t('المدينة','City','Şehir')}><select className={field+' h-12 self-start'} required disabled={loading} value={value} onChange={e=>onChange(e.target.value)}>
    <option value="" disabled>{loading?t('تحميل المدن…','Loading cities…','Şehirler yükleniyor…'):t('اختر المدينة','Choose a city','Şehir seçin')}</option>
    {cities.map(city=><option value={city.id} key={city.id}>{t(city.nameAr,city.nameEn,city.nameTr)}</option>)}
  </select></Field>;
}
export function Cities({token,cities,onCreated}:{token:string;cities:City[];onCreated:()=>void}){
  const {t}=useLocale(),action=useAction();
  const [value,setValue]=useState({nameAr:'',nameEn:'',nameTr:''}),slug=citySlug(value.nameEn);
  async function submit(event:FormEvent){event.preventDefault();await action.run(async()=>{
    await api('/v1/admin/cities',{method:'POST',token,body:{...value,slug}});
    setValue({nameAr:'',nameEn:'',nameTr:''});onCreated();
  },t('تمت إضافة المدينة. يمكنك اختيارها للفنادق الآن.','City added. You can now select it for hotels.'));}
  return <Panel title={t('المدن والوجهات','Cities & destinations')} subtitle={t('أضف مدينة قبل إنشاء فندق فيها. ستظهر الفنادق المنشورة تحت قسم مستقل باسم المدينة؛ لا يؤدي ذلك إلى تفعيل الحجز أو إنشاء أسعار.','Add a city before creating hotels there. Published hotels appear under their own city section; adding a city does not enable booking or create rates.')}>
    <div className="mb-4 flex flex-wrap gap-2">{cities.map(city=><span key={city.id} className="rounded-full bg-fawn-soft px-4 py-2 text-sm text-teal">{t(city.nameAr,city.nameEn,city.nameTr)}</span>)}</div>
    <details><summary className="cursor-pointer font-bold text-teal">{t('إضافة مدينة جديدة','Add a new city')}</summary>
      <form onSubmit={submit} className="mt-5 grid gap-4"><Alert>{action.error}</Alert><Alert success>{action.notice}</Alert><div className="grid items-start gap-4 sm:grid-cols-3">
        {(['nameAr','nameEn','nameTr'] as const).map((key,index)=><Field key={key} label={[t('الاسم بالعربية','Arabic name'),t('الاسم بالإنجليزية','English name'),t('الاسم بالتركية','Turkish name')][index]}><input className={field} required minLength={2} maxLength={150} dir={index===0?'rtl':'ltr'} value={value[key]} onChange={e=>setValue(v=>({...v,[key]:e.target.value}))}/></Field>)}
      </div><p className="text-xs leading-7 text-coffee/60">{t('المعرّف يُنشأ من الاسم الإنجليزي تلقائيًا.','The identifier is generated automatically from the English name.')} <span dir="ltr">{slug||'—'}</span></p>
      <Button type="submit" busy={action.busy} disabled={!slug}><Plus size={17}/>{t('إضافة المدينة','Add city')}</Button></form>
    </details>
  </Panel>;
}
