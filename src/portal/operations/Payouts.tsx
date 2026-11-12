import { useState, type FormEvent } from 'react';
import { api, query, sar, type Pagination } from '../api';
import { useLocale } from '../shared/Locale';
import { useAction, useResource } from '../shared/hooks';
import { PasswordConfirmation, UpdateControls, GrowingTextarea } from '../shared/inputs';
import { Alert, Button, Empty, Field, Loading, Pager, Panel, Refresh, Status, field } from '../shared/ui';
import type { OperationsProps } from './types';

type Entry = {id:string;hotelId:string;hotelName:string;hotelNameAr:string;bookingId:string;hotelShareHalalas:number;netHalalas:number;fundingKnown:boolean;payoutReserved:boolean;cancellationPending:boolean;bookingStatus:string;cancellationReviewed:boolean;refundReservedHalalas:number;provider:string};
type Batch = {id:string;hotelId:string;hotelNameAr:string;hotelNameEn:string;amountHalalas:number;note:string;status:string;executionMode:string|null;reference:string|null;reconciliationNote:string|null;itemCount:number;mockOnly:boolean};

export function PayoutAction({token,batch,entries,simulation,refresh,onDiscard}:{token:string;batch?:Batch;entries?:Entry[];simulation:boolean;refresh:()=>void;onDiscard?:()=>void}) {
  const {t,language}=useLocale(),action=useAction();
  const [note,setNote]=useState(''),[reference,setReference]=useState('');
  const [operation,setOperation]=useState(''),[outcome,setOutcome]=useState(''),[confirm,setConfirm]=useState(false),[key,setKey]=useState(()=>crypto.randomUUID());
  const total=entries?.reduce((sum,entry)=>sum+entry.hotelShareHalalas,0)??batch?.amountHalalas??0;
  const canSimulate=simulation&&!!batch?.mockOnly;
  function discard() {
    setNote('');setReference('');setOperation('');setOutcome('');setKey(crypto.randomUUID());setConfirm(false);
    action.setError('');action.setNotice('');
    onDiscard?.();
  }
  async function perform(password: string) {
    await action.run(async()=>{
      try {
        const credentials={adminPassword:password};
        if(entries?.length) await api('/v1/admin/payouts',{method:'POST',token,idempotencyKey:key,body:{...credentials,hotelId:entries[0].hotelId,settlementIds:entries.map(entry=>entry.id),note}});
        else if(batch) await api(`/v1/admin/payouts/${batch.id}/action`,{method:'POST',token,body:{...credentials,action:batch.status==='uncertain'?'reconcile':operation,
          ...(batch.status==='uncertain'||operation==='execute'?{outcome}:{}),...(batch.status==='uncertain'?{reference,note}:{})}});
        setNote('');setReference('');setOperation('');setOutcome('');setKey(crypto.randomUUID());refresh();
      } finally {setConfirm(false);}
    },t('تم تحديث الدفعة. لم يتم تحويل أموال حقيقية.','Batch updated. No real money transferred.'));
  }
  function submit(event:FormEvent){event.preventDefault();setConfirm(true);}
  return <form onSubmit={submit} className="mt-5 grid gap-4">
    <UpdateControls busy={action.busy || !!action.retryAfter || confirm} disabled={!!batch && !canSimulate && operation !== 'void'} onDiscard={discard} />
    <Alert>{action.error}</Alert><Alert success>{action.notice}</Alert>
    <fieldset disabled={action.busy || confirm} className="contents">
    <p className="rounded-2xl bg-sand/50 p-4 font-bold">{t('مجموع الحصص المختارة','Selected shares total')}: {sar(total,language)}</p>
    {entries && <Field label={t('دليل مراجعة حصص الفندق والموافقة','Hotel share review evidence and approval')}><GrowingTextarea className={field} required minLength={5} maxLength={2000} value={note} onChange={e=>{setNote(e.target.value);setKey(crypto.randomUUID());}} /></Field>}
    {batch?.status==='draft' && <Field label={t('الإجراء','Action')}><select className={field} required value={operation} onChange={e=>setOperation(e.target.value)}><option value="" disabled>{t('اختر الإجراء','Choose action')}</option><option value="execute" disabled={!canSimulate}>{t('محاكاة تحويل محلي فقط','Simulate local transfer only')}</option><option value="void">{t('إلغاء المسودة وتحرير الحصص','Void draft and release shares')}</option></select></Field>}
    {batch && (operation==='execute'||batch.status==='uncertain') && <Field label={t('نتيجة المحاكاة بعد المراجعة','Simulation outcome after review')} hint={t('لا تخمن النتيجة. الحالة غير المؤكدة تحجز الحصص وتمنع التحويل مرة أخرى.','Do not guess. Uncertain results reserve the shares and prevent another transfer.')}><select className={field} required value={outcome} onChange={e=>setOutcome(e.target.value)}><option value="" disabled>{t('اختر نتيجة','Choose outcome')}</option><option value="succeeded">{t('نجاح تجريبي','Simulated success')}</option><option value="failed">{t('فشل تجريبي مؤكد','Confirmed simulated failure')}</option>{batch.status==='draft' && <option value="uncertain">{t('نتيجة غير مؤكدة','Uncertain result')}</option>}</select></Field>}
    {batch?.status==='uncertain' && <><Field label={t('أعد إدخال مرجع المحاكاة','Re-enter simulation reference')}><input className={field} required dir="ltr" maxLength={100} value={reference} onChange={e=>setReference(e.target.value)} /></Field><Field label={t('دليل مراجعة النتيجة','Outcome review evidence')}><GrowingTextarea className={field} required minLength={5} maxLength={2000} value={note} onChange={e=>setNote(e.target.value)} /></Field></>}
    </fieldset>
    {confirm && <PasswordConfirmation title={t('تأكيد العملية المالية؟','Confirm financial operation?')} busy={action.busy} onCancel={discard} onConfirm={password=>void perform(password)}>{sar(total,language)} · {t('المسودة تحجز الحصص فقط. التنفيذ والمراجعة محاكاة محلية، وليسا تحويلاً بنكيًا. لا يوجد اتصال بمزود دفع.','Drafts reserve shares only. Execution and reconciliation are local simulations, not bank transfers. No payment provider is contacted.')}</PasswordConfirmation>}
  </form>;
}
function BatchDetails({token,id}:{token:string;id:string}) {
  const {t,language}=useLocale(),[open,setOpen]=useState(false);
  const resource=useResource<{items:{settlementId:string;bookingId:string;amountHalalas:number;releasedAt:string|null}[]}>(open?`/v1/admin/payouts/${id}`:null,token);
  return <div className="mt-4"><Button variant="secondary" onClick={()=>setOpen(!open)}>{open?t('إخفاء الحجوزات','Hide bookings'):t('عرض الحجوزات في الدفعة','Show batch bookings')}</Button>
    {open && <div className="mt-4 grid gap-3"><Alert>{resource.error}</Alert>{resource.loading?<Loading/>:resource.data?.items.map(item=><div key={item.settlementId} className="min-w-0 rounded-xl bg-sand/30 p-3"><p className="break-all font-mono text-xs" dir="ltr">{item.bookingId}</p><p className="mt-2 text-sm">{sar(item.amountHalalas,language)} · {item.releasedAt?t('تم تحرير الحصة','Share released'):t('حصة محجوزة أو مسواة','Share reserved or settled')}</p></div>)}</div>}
  </div>;
}
export function Payouts({token,hotelId}:Pick<OperationsProps,'token'|'hotelId'>) {
  const {t,language}=useLocale(),[mode,setMode]=useState<'history'|'prepare'>('history'),[offset,setOffset]=useState(0),[selected,setSelected]=useState<Entry[]>([]);
  const config=useResource<{simulationEnabled:boolean}>('/v1/admin/finance/config',token);
  const resource=useResource<{payouts?:Batch[];settlements?:Entry[];pagination:Pagination}>(mode==='prepare'&&!hotelId?null:`/v1/admin/${mode==='history'?'payouts':'settlements'}?${query({hotelId,status:mode==='prepare'?'recorded':undefined,offset,limit:20})}`,token);
  const eligible=(entry:Entry)=>entry.fundingKnown&&!entry.payoutReserved&&!entry.cancellationPending&&(entry.bookingStatus!=='cancelled'||entry.cancellationReviewed)&&entry.refundReservedHalalas===0&&entry.hotelShareHalalas>0&&entry.hotelShareHalalas<=entry.netHalalas;
  function refresh(){setSelected([]);resource.refresh();}
  return <Panel className="!border-0 !p-0 !shadow-none" title={t('دفعات الفنادق','Hotel payout batches')} subtitle={t('حدد الحصص المعتمدة لفندق واحد. لا نفترض أي نسبة أو سياسة، والتحويل الحقيقي معطل.','Select approved shares for one hotel. No percentage or policy is assumed; real transfers are disabled.')} action={<Refresh onClick={refresh} busy={resource.loading}/>}>
    <Alert>{resource.error||config.error}</Alert><p className="mb-5 rounded-2xl bg-sand/50 p-4 text-sm leading-7">{t('الحصص المحجوزة لا يمكن تعديلها أو استخدامها في دفعة ثانية. النجاح التجريبي يميز السجل كمحاكاة، ولا يعني وصول مبلغ للفندق.','Reserved shares cannot be edited or used in a second batch. Simulated success marks the ledger as simulation, not as money received by the hotel.')}</p>
    <div className="mb-5 flex flex-wrap gap-2">{(['history','prepare'] as const).map(value=><Button key={value} variant={mode===value?'primary':'secondary'} onClick={()=>{setMode(value);setOffset(0);setSelected([]);}}>{value==='history'?t('سجل الدفعات','Batch history'):t('إعداد دفعة فندق','Prepare hotel payout')}</Button>)}</div>
    {mode==='prepare'&&!hotelId?<Empty title={t('اختر الفندق من القائمة أعلى الصفحة','Choose a hotel from the selector above')}/>:resource.loading?<Loading/>:<div className="grid gap-4">
      {mode==='prepare'?resource.data?.settlements?.map(entry=><label key={entry.id} className="flex min-w-0 gap-3 rounded-2xl border border-coffee/10 p-5"><input className="mt-1 h-5 w-5 shrink-0 accent-teal" type="checkbox" disabled={!eligible(entry)||(!selected.some(item=>item.id===entry.id)&&selected.length>=100)} checked={selected.some(item=>item.id===entry.id)} onChange={e=>setSelected(e.target.checked?[...selected,entry]:selected.filter(item=>item.id!==entry.id))}/><div className="min-w-0"><strong>{language==='ar'?entry.hotelNameAr:entry.hotelName} · {sar(entry.hotelShareHalalas,language)}</strong><p className="mt-2 break-all font-mono text-xs" dir="ltr">{entry.bookingId}</p><p className="mt-2 text-sm">{eligible(entry)?t('حصة مسجلة قابلة للحجز — يعاد التحقق عند الحفظ والتنفيذ','Recorded share available — rechecked on save and execution'):t('غير متاح: راجع حصة الفندق، تمويل الحجز، الاستردادات، طلب الإلغاء أو دفعة محجوزة.','Unavailable: review allocation, funding, refunds, cancellation or an existing batch reservation.')}</p></div></label>):resource.data?.payouts?.map(batch=><article key={batch.id} className="min-w-0 rounded-2xl border border-coffee/10 p-5"><div className="flex flex-wrap justify-between gap-3"><strong>{language==='ar'?batch.hotelNameAr:batch.hotelNameEn} · {sar(batch.amountHalalas,language)}</strong><Status value={batch.status}/></div><p className="mt-3 whitespace-pre-wrap break-words text-sm leading-7">{batch.note}</p><p className="mt-2 text-sm font-bold text-teal">{batch.executionMode==='simulation'?t('محاكاة محلية — لم تحوّل أموال حقيقية','Local simulation — no real money transferred'):t('مسودة فقط — لم ينفذ تحويل','Draft only — no transfer executed')} · {batch.itemCount} {t('حجز','bookings')}</p><p className="mt-2 break-all font-mono text-xs" dir="ltr">{batch.reference||batch.id}</p>{batch.reconciliationNote && <p className="mt-3 whitespace-pre-wrap break-words text-sm">{batch.reconciliationNote}</p>}<BatchDetails token={token} id={batch.id}/>{['draft','uncertain'].includes(batch.status)&&<details className="mt-4"><summary className="cursor-pointer font-bold text-teal">{t('مراجعة الإجراء','Review action')}</summary><PayoutAction token={token} batch={batch} simulation={!!config.data?.simulationEnabled} refresh={refresh}/></details>}</article>)}
      {(mode==='history'?!resource.data?.payouts?.length:!resource.data?.settlements?.length)&&<Empty title={t('لا توجد سجلات','No records')}/>}
    </div>}
    <Pager offset={offset} next={resource.data?.pagination.nextOffset} busy={resource.loading} onChange={setOffset}/>
    {mode==='prepare'&&selected.length>0&&<PayoutAction key={selected.map(entry=>entry.id).sort().join(',')} token={token} entries={selected} simulation={false} onDiscard={()=>setSelected([])} refresh={()=>{refresh();setMode('history');setOffset(0);}}/>}
  </Panel>;
}
