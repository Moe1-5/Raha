import { useEffect, useState, type FormEvent } from 'react';
import { api,sar } from '../api';
import { useLocale } from '../shared/Locale';
import { useAction,useResource } from '../shared/hooks';
import { Alert,Button,Field,Panel,field,Loading,Refresh } from '../shared/ui';
import { blankDiscountForm, discountRequest, discountState, type DiscountForm } from './discount-form';
import type { OperationsProps } from './types';
type Discount={id:string;code:string;kind:'percentage'|'fixed';value:number;maxDiscountHalalas:number|null;minimumHalalas:number;hotelId:string|null;startsAt:string;endsAt:string;maxUses:number;used:number;reserved:number;isActive:boolean};
export function Discounts(props:OperationsProps) {
  const {t,name,language}=useLocale(),action=useAction(),data=useResource<{discounts:Discount[]}>('/v1/admin/discounts',props.token),[form,setForm]=useState(blankDiscountForm),[createdCode,setCreatedCode]=useState(''),[now,setNow]=useState(Date.now);
  useEffect(()=>{const timer=window.setInterval(()=>setNow(Date.now()),30000);return()=>window.clearInterval(timer);},[]);
  const set=(key:keyof DiscountForm,value:string)=>setForm(v=>({...v,[key]:value} as DiscountForm));
  const hotelName=(id:string)=>{const hotel=props.hotels.find(h=>h.id===id);return hotel?name(hotel):id;};
  const statusLabel=(d:Discount)=>({
    disabled:t('معطّل','Disabled'), expired:t('انتهت الصلاحية','Expired'),
    scheduled:t('مجدول — لم يبدأ بعد','Scheduled — not started'), exhausted:t('اكتمل حد الاستخدام','Usage limit reached'),
    reserved:t('كل الاستخدامات المتبقية محجوزة مؤقتًا','Remaining uses temporarily reserved'), available:t('متاح للاستخدام','Available'),
  })[discountState(d,now)];
  async function create(event:FormEvent){event.preventDefault();await action.run(async()=>{
    const result=await api<{code:string}>('/v1/admin/discounts',{method:'POST',token:props.token,body:discountRequest(form)});
    setForm(blankDiscountForm());data.refresh();setCreatedCode(result.code);
  });}
  return <div className="grid gap-6"><Alert>{action.error||data.error}</Alert><Alert success>{action.notice}</Alert>
    {createdCode&&<Alert success><span>{t('تم إنشاء الرمز. شاركه مع العميل:','Code created. Share it with your customer:')} </span><strong dir="ltr" className="select-all break-all">{createdCode}</strong></Alert>}
    <Panel title={t('إنشاء رمز خصم','Create a discount code')} subtitle={t('يطبّق على إجمالي الحجز قبل الدفع. الأسعار الليلية الأصلية محفوظة. شروط الرمز ثابتة؛ عطّله وأنشئ رمزًا جديدًا لتغيير الشروط.','Applies to the booking total before payment. Original nightly rates are retained. Terms are fixed; disable and create a new code to change them.')}>
      <form onSubmit={create}><fieldset disabled={action.busy} className="grid gap-4 sm:grid-cols-2">
        <Field label={t('الرمز (اتركه فارغًا لتوليده)','Code (leave blank to generate)')}><input className={field} dir="ltr" maxLength={32} pattern="[A-Z0-9][A-Z0-9_-]{2,31}" value={form.code} onChange={e=>set('code',e.target.value.toUpperCase())}/></Field>
        <Field label={t('نوع الخصم','Discount type')}><select className={field} value={form.kind} onChange={e=>set('kind',e.target.value)}><option value="percentage">{t('نسبة مئوية','Percentage')}</option><option value="fixed">{t('مبلغ بالريال','Fixed SAR amount')}</option></select></Field>
        <Field label={form.kind==='percentage'?t('النسبة (١–٩٠٪)','Percentage (1–90%)'):t('مبلغ الخصم (ريال)','Discount amount (SAR)')}><input required type="number" className={field} min={form.kind==='percentage'?1:.01} max={form.kind==='percentage'?90:1000000} step={form.kind==='percentage'?1:.01} value={form.value} onChange={e=>set('value',e.target.value)}/></Field>
        <Field label={t('الحد الأقصى للخصم بالريال (اختياري)','Maximum discount in SAR (optional)')}><input type="number" className={field} min="0.01" max={1000000} step="0.01" value={form.cap} onChange={e=>set('cap',e.target.value)}/></Field>
        <Field label={t('الحد الأدنى لقيمة الحجز بالريال (اختياري)','Minimum booking subtotal in SAR (optional)')}><input type="number" className={field} min={0} max={1000000} step="0.01" value={form.minimum} onChange={e=>set('minimum',e.target.value)}/></Field>
        <Field label={t('الفندق','Hotel')}><select className={field} value={form.hotelId} onChange={e=>set('hotelId',e.target.value)}><option value="">{t('كل الفنادق','All hotels')}</option>{props.hotels.map(h=><option value={h.id} key={h.id}>{name(h)}</option>)}</select></Field>
        <Field label={t('بداية قبول الرمز (توقيت جهازك)','Accept bookings from (your device time)')}><input required type="datetime-local" className={field} value={form.startsAt} onChange={e=>set('startsAt',e.target.value)}/></Field>
        <Field label={t('نهاية قبول الرمز (توقيت جهازك)','Accept bookings until (your device time)')}><input required type="datetime-local" className={field} min={form.startsAt} value={form.endsAt} onChange={e=>set('endsAt',e.target.value)}/></Field>
        <Field label={t('إجمالي مرات الاستخدام','Total usage limit')}><input required type="number" min={1} max={1000000} step={1} className={field} value={form.maxUses} onChange={e=>set('maxUses',e.target.value)}/></Field>
        <Button type="submit" busy={action.busy}>{t('إنشاء الرمز','Create code')}</Button>
      </fieldset></form>
    </Panel>
    <Panel title={t('الرموز والاستخدام','Codes & usage')} action={<Refresh onClick={data.refresh} busy={data.loading||action.busy}/>} subtitle={t('الحجوزات المؤكدة تستهلك استخدامًا حتى بعد إلغائها. الحجز المؤقت يحجز استخدامًا حتى انتهاء مهلته. لا يغيّر التعطيل سعر حجز مؤقت قائم.','Confirmed bookings consume a use even after cancellation. Temporary holds reserve a use until expiry. Disabling a code does not change an existing held price.')}>
      {data.loading?<Loading/>:!data.data?.discounts.length?<p>{t('لا توجد رموز بعد','No codes yet')}</p>:data.data.discounts.map(d=><article key={d.id} className="mb-4 grid gap-3 rounded-2xl border border-coffee/10 p-4">
        <div className="flex flex-wrap justify-between gap-3"><strong dir="ltr" className="select-all break-all">{d.code}</strong><span>{d.kind==='percentage'?`${d.value}%`:sar(d.value,language)} · {statusLabel(d)}</span></div>
        <p className="text-sm">{t('مستخدم / محجوز / الحد','Used / reserved / limit')}: {d.used} / {d.reserved} / {d.maxUses} · {d.hotelId?hotelName(d.hotelId):t('كل الفنادق','All hotels')}</p>
        <p className="text-sm">{new Date(d.startsAt).toLocaleString(language)} → {new Date(d.endsAt).toLocaleString(language)} · {t('الحد الأدنى','Minimum')}: {sar(d.minimumHalalas,language)}{d.maxDiscountHalalas?` · ${t('أقصى خصم','Discount cap')}: ${sar(d.maxDiscountHalalas,language)}`:''}</p>
        <Button variant="secondary" busy={action.busy} onClick={()=>void action.run(async()=>{await api(`/v1/admin/discounts/${d.id}`,{method:'PATCH',token:props.token,body:{isActive:!d.isActive}});data.refresh();},t('تم تحديث حالة الرمز','Code status updated'))}>{d.isActive?t('تعطيل الرمز','Disable code'):t('تفعيل الرمز','Enable code')}</Button>
      </article>)}
    </Panel>
  </div>;
}
