import { useState } from 'react';
import { api } from '../api';
import { useLocale } from '../shared/Locale';
import { useResource,useAction } from '../shared/hooks';
import { Alert,Button,Field,Panel,field } from '../shared/ui';
import { PasswordConfirmation } from '../shared/inputs';
type SeedRun={id:string;profile:string;counts:{customers:number;bookings:number};createdAt:string};
export function DemoTesting({token}:{token:string}) {
  const {t}=useLocale(),action=useAction(),data=useResource<{runs:SeedRun[];profiles:Record<string,{customers:number;bookings:number}>}>('/v1/admin/demo',token);
  const [profile,setProfile]=useState('preview'),[ack,setAck]=useState(false),[confirm,setConfirm]=useState(false),[runId,setRunId]=useState(()=>crypto.randomUUID());
  async function seed(password:string) {
    await action.run(async()=>{try {
      const result=await api<{customers:number;bookings:number}>('/v1/admin/demo/seed',{method:'POST',token,body:{profile,runId,adminPassword:password,acknowledge:'SYNTHETIC DATA ONLY'}});
      setRunId(crypto.randomUUID());setAck(false);data.refresh();
      window.dispatchEvent(new Event('raha-media-changed'));
    }finally{setConfirm(false);}},t('تم إنشاء بيانات الاختبار. لم تتحرك أموال حقيقية.','Demo data created. No real money moved.'));
  }
  return <Panel title={t('بيانات الاختبار (Seeding)','Demo data / Seeding')} subtitle={t('الفنادق والصور من نسخة الإنتاج؛ العملاء والحجوزات والمدفوعات المضافة اصطناعية فقط.','Production hotel names and photos; generated customers, reservations and payments are synthetic only.')}>
    <Alert>{data.error||action.error}</Alert><Alert success>{action.notice}</Alert>
    <p className="mb-5 text-sm leading-7">{t('لا يتم نسخ البيانات التي أدخلتها يدويًا في نسخة الاختبار. الإضافة لا تحذف بيانات النسخة التجريبية الحالية. لا توجد مدفوعات حقيقية.','Manual review data is not copied. Seeding adds data without deleting existing demo records. No real payments or external emails.')}<br/>{t('إنشاء بيانات كثيرة ليس اختبار حمل متزامن؛ يجب تشغيله منفصلًا.','Dense data is not a concurrent-load test; run load tests separately.')}</p>
    <form className="grid gap-4" onSubmit={event=>{event.preventDefault();setConfirm(true);}}>
      <Field label={t('حجم بيانات الاختبار','Dataset size')}><select className={field} value={profile} disabled={action.busy||confirm} onChange={e=>{setProfile(e.target.value);setRunId(crypto.randomUUID());}}>
        <option value="preview">{t('معاينة: 120 عميل و600 حجز','Preview: 120 customers / 600 bookings')}</option>
        <option value="dense">{t('كثيف: 2000 عميل و10000 حجز','Dense: 2,000 customers / 10,000 bookings')}</option>
      </select></Field>
      <label className="flex gap-3 text-sm"><input type="checkbox" required checked={ack} disabled={action.busy||confirm} onChange={e=>setAck(e.target.checked)}/>{t('أوافق على إضافة بيانات اصطناعية إلى قاعدة البيانات التجريبية فقط.','I understand this adds synthetic data to the isolated demo database only.')}</label>
      <Button type="submit" disabled={!ack||!data.data||confirm} busy={action.busy||!!action.retryAfter}>{t('إنشاء بيانات الاختبار','Seed demo data')}</Button>
    </form>
    {confirm&&<PasswordConfirmation title={t('إنشاء بيانات الاختبار؟','Seed this demo dataset?')} busy={action.busy} onCancel={()=>{setConfirm(false);setAck(false);}} onConfirm={password=>void seed(password)}>
      {t('ستضاف الحجوزات والعملاء والدعم والإلغاء والاستردادات ودفعات الفنادق والإشعارات والسجل. جميعها تجريبية.','Adds customers, reservations, support, cancellation cases, refunds, hotel payouts, notifications and audit records. All are synthetic.')}
    </PasswordConfirmation>}
    <div className="mt-6 grid gap-3">{data.data?.runs.map(run=><div key={run.id} className="rounded-xl border border-coffee/10 p-3 text-sm">{run.profile} · {run.counts.customers} / {run.counts.bookings} · {new Date(run.createdAt).toLocaleString()} </div>)}</div>
  </Panel>;
}
