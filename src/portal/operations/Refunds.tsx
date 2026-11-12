import { useState, type FormEvent } from 'react';
import { api, query, sar, type Pagination } from '../api';
import { useLocale } from '../shared/Locale';
import { useResource, useAction } from '../shared/hooks';
import { PasswordConfirmation, UpdateControls, GrowingTextarea } from '../shared/inputs';
import { Alert, Button, Empty, Field, Loading, Pager, Panel, Refresh, Status, field } from '../shared/ui';
import type { OperationsProps } from './types';

type Payment = { id: string; provider: string; reference: string; amountHalalas: number; refundedHalalas: number; reservedHalalas: number; refundableHalalas: number; guestName: string; hotelNameAr: string; hotelNameEn: string; fundingPayment: boolean | null; bookingId: string | null };
type Refund = { id: string; paymentAttemptId: string; amountHalalas: number; reason: string; status: string; provider: string; executionMode: string | null; reference: string | null; reconciliationNote: string | null; refundBlocked?: boolean; hotelNameAr: string; hotelNameEn: string };

/** Each money-related operation has its own empty credentials and confirmation. */
export function RefundForm({ token, payment, refund, simulation, refresh }: { token: string; payment?: Payment; refund?: Refund; simulation: boolean; refresh: () => void }) {
  const { t, language } = useLocale(), action = useAction();
  const [amount, setAmount] = useState(''), [reason, setReason] = useState('');
  const [key, setKey] = useState(() => crypto.randomUUID()), [confirm, setConfirm] = useState(false);
  const [operation, setOperation] = useState(''), [outcome, setOutcome] = useState(''), [reference, setReference] = useState('');
  const canSimulate = simulation && (payment?.provider ?? refund?.provider) === 'mock';
  function discard() {
    setAmount(''); setReason(''); setOperation(''); setOutcome(''); setReference(''); setKey(crypto.randomUUID()); setConfirm(false);
    action.setError(''); action.setNotice('');
  }
  function submit(event: FormEvent) { event.preventDefault(); setConfirm(true); }
  async function perform(password: string) {
    const credentials = { adminPassword: password };
    await action.run(async () => {
      try {
        if (payment) await api('/v1/admin/refunds', { method: 'POST', token, idempotencyKey: key, body: { ...credentials, paymentAttemptId: payment.id, amountHalalas: Math.round(Number(amount) * 100), reason } });
        else if (refund) await api(`/v1/admin/refunds/${refund.id}/action`, { method: 'POST', token, body: { ...credentials, action: refund.status === 'uncertain' ? 'reconcile' : operation,
          ...(operation !== 'void' || refund.status === 'uncertain' ? { outcome } : {}), ...(refund.status === 'uncertain' ? { reference, note: reason } : {}) } });
        setAmount(''); setReason(''); setReference(''); setKey(crypto.randomUUID()); refresh();
      } finally { setConfirm(false); }
    }, t('تم تحديث سجل الاسترداد. لا توجد حركة أموال حقيقية.', 'Refund record updated. No real money moved.'));
  }
  return <form onSubmit={submit} className="mt-4 grid gap-4">
    <UpdateControls busy={action.busy || !!action.retryAfter || confirm} disabled={!!refund && ((!canSimulate && operation !== 'void') || (!!refund.refundBlocked && operation !== 'void'))} onDiscard={discard} />
    <Alert>{action.error}</Alert><Alert success>{action.notice}</Alert>
    {refund?.refundBlocked && <p role="status" className="text-sm font-bold text-teal">{t('رُفض الإلغاء: استرداد الدفعة الأصلية محظور. يمكنك إلغاء المسودة فقط.', 'Cancellation declined: original-payment refund blocked. You can only void this draft.')}</p>}
    <fieldset disabled={action.busy || confirm} className="contents">
    {payment && <><Field label={t('مبلغ الاسترداد (ريال)', 'Refund amount (SAR)')} hint={t('المتاح بعد حجز المبالغ السابقة', 'Available after existing reservations') + ': ' + sar(payment.refundableHalalas, language)}>
      <input className={field} type="number" min="0.01" step="0.01" max={payment.refundableHalalas / 100} required value={amount} onChange={e => { setAmount(e.target.value); setKey(crypto.randomUUID()); }} />
    </Field><Field label={t('سبب وموافقة الاسترداد', 'Refund reason and approval')}><GrowingTextarea className={field} required minLength={5} maxLength={2000} value={reason} onChange={e => { setReason(e.target.value); setKey(crypto.randomUUID()); }} /></Field></>}
    {refund?.status === 'draft' && <Field label={t('الإجراء', 'Action')}><select className={field} required value={operation} onChange={e => setOperation(e.target.value)}>
      <option value="" disabled>{t('اختر الإجراء', 'Choose an action')}</option>
      <option value="execute" disabled={!canSimulate || refund.refundBlocked}>{t('تشغيل محاكاة محلية فقط', 'Run local simulation only')}</option><option value="void">{t('إلغاء مسودة الاسترداد', 'Void refund draft')}</option>
    </select></Field>}
    {refund && (refund.status === 'uncertain' || operation === 'execute') && <Field label={t('نتيجة الاختبار المحلي', 'Local test outcome')} hint={t('حالة غير مؤكدة تحجز المبلغ وتمنع إعادة التنفيذ حتى المراجعة.', 'An uncertain result reserves the amount and prevents re-execution until reconciliation.')}>
      <select className={field} required value={outcome} onChange={e => setOutcome(e.target.value)}><option value="" disabled>{t('اختر النتيجة بعد المراجعة', 'Choose outcome after review')}</option><option value="succeeded">{t('نجاح تجريبي', 'Simulated success')}</option><option value="failed">{t('فشل تجريبي مؤكد', 'Confirmed simulated failure')}</option>{refund.status === 'draft' && <option value="uncertain">{t('نتيجة غير مؤكدة', 'Uncertain result')}</option>}</select>
    </Field>}
    {refund?.status === 'uncertain' && <><Field label={t('أعد إدخال مرجع المحاكاة الظاهر', 'Re-enter the displayed simulation reference')}><input className={field} dir="ltr" required value={reference} maxLength={100} onChange={e => setReference(e.target.value)} /></Field>
      <Field label={t('دليل مراجعة النتيجة التجريبية', 'Simulated outcome review evidence')}><GrowingTextarea className={field} required minLength={5} maxLength={2000} value={reason} onChange={e => setReason(e.target.value)} /></Field></>}
    </fieldset>
    {confirm && <PasswordConfirmation title={payment ? t('حجز مبلغ للاسترداد؟', 'Reserve this refund amount?') : t('تأكيد تحديث الاسترداد؟', 'Confirm refund update?')} busy={action.busy} onCancel={discard} onConfirm={password => void perform(password)}>
      {t('المسودة تحجز المبلغ ولا تعيد الدفع. التنفيذ هنا محاكاة فقط ولا يرسل طلبًا لأي مزود. لا تخمن نتيجة غير مؤكدة.', 'Drafts reserve funds without refunding. Execution here is simulation only and never contacts a provider. Do not guess an uncertain result.')}
    </PasswordConfirmation>}
  </form>;
}

export function Refunds({ token, hotelId }: Pick<OperationsProps, 'token' | 'hotelId'>) {
  const { t, language } = useLocale(), [mode, setMode] = useState<'history' | 'payments'>('history'), [offset, setOffset] = useState(0), [status, setStatus] = useState('');
  const config = useResource<{ simulationEnabled: boolean; liveExecutionEnabled: boolean }>('/v1/admin/finance/config', token);
  const list = useResource<{ payments?: Payment[]; refunds?: Refund[]; pagination: Pagination }>(`/v1/admin/${mode === 'history' ? 'refunds' : 'refund-payments'}?${query({ hotelId, status: mode === 'history' ? status : undefined, offset, limit: 20 })}`, token);
  return <Panel className="!border-0 !p-0 !shadow-none" title={t('الاستردادات', 'Refunds')} subtitle={t('مسودات ومراجعة ومحاكاة آمنة فقط. الاسترداد لا يلغي الحجز ولا يفترض سياسة أو نسبة للفندق.', 'Safe drafts, reconciliation and simulation only. Refunds do not cancel bookings or assume a hotel policy/share.')} action={<Refresh onClick={list.refresh} busy={list.loading} />}>
    <Alert>{list.error || config.error}</Alert><p className="mb-5 rounded-2xl bg-sand/50 p-4 text-sm leading-7">{t('تحريك الأموال الحقيقية معطل. المسودة تحجز مبلغًا؛ النجاح التجريبي ليس استردادًا بنكيًا. الاسترداد من الدفعة الأصلية يخفض الرصيد المتاح لحصة الفندق.', 'Real money execution is disabled. Drafts reserve amounts; simulated success is not a bank refund. Refunds from the funding payment reduce the amount available for the hotel share.')}</p>
    <div className="mb-5 flex flex-wrap gap-2">{(['history','payments'] as const).map(value => <Button key={value} variant={mode === value ? 'primary' : 'secondary'} onClick={() => { setMode(value); setOffset(0); setStatus(''); }}>{value === 'history' ? t('سجل الاستردادات', 'Refund history') : t('اختيار دفعة للاسترداد', 'Select payment to refund')}</Button>)}</div>
    {mode === 'payments' && <p className="mb-5 text-sm leading-7 text-coffee/70">{t('الدفعات الأصلية ذات قرار إلغاء مرفوض لا تظهر هنا. راجع القرار في الحجوزات. الدفعات الإضافية تُراجع بشكل منفصل.', 'Original payments with a declined cancellation are excluded here. Review the decision in Reservations. Extra payments are reviewed separately.')}</p>}
    {mode === 'history' && <Field label={t('فلتر الحالة', 'Status filter')}><select className={field + ' mb-5'} value={status} onChange={e => { setStatus(e.target.value); setOffset(0); }}><option value="">{t('الكل', 'All')}</option>{[['draft','مسودة','Draft'],['succeeded','نجح','Succeeded'],['uncertain','غير مؤكد','Uncertain'],['failed','فشل','Failed'],['voided','مسودة ملغاة','Voided']].map(([value,ar,en]) => <option key={value} value={value}>{t(ar,en)}</option>)}</select></Field>}
    {list.loading ? <Loading /> : <div className="grid gap-4">
      {mode === 'payments' ? list.data?.payments?.map(payment => <article key={payment.id} className="min-w-0 rounded-2xl border border-coffee/10 p-5">
        <strong>{language === 'ar' ? payment.hotelNameAr : payment.hotelNameEn} · {payment.guestName || t('دفعة دون حجز', 'Payment without booking')}</strong>
        <p className="mt-3 text-sm leading-7">{t('الدفعة', 'Payment')}: {sar(payment.amountHalalas,language)} · {t('مسترد', 'Refunded')}: {sar(payment.refundedHalalas,language)} · {t('محجوز للاسترداد', 'Reserved for refunds')}: {sar(payment.reservedHalalas,language)}</p>
        <p className="mt-2 break-all font-mono text-xs" dir="ltr">{payment.provider} · {payment.reference}</p><p className="mt-2 text-xs text-coffee/60">{payment.fundingPayment ? t('دفعة تمويل الحجز', 'Booking funding payment') : t('دفعة إضافية أو تمويل غير محدد — راجع السجل قبل اعتماد أي سياسة.', 'Extra payment or unknown funding — review the ledger before approving any policy.')}</p>
        {payment.refundableHalalas > 0 && <details className="mt-4"><summary className="cursor-pointer font-bold text-teal">{t('إعداد استرداد', 'Prepare refund')}</summary><RefundForm token={token} payment={payment} simulation={!!config.data?.simulationEnabled} refresh={list.refresh} /></details>}
      </article>) : list.data?.refunds?.map(refund => <article key={refund.id} className="min-w-0 rounded-2xl border border-coffee/10 p-5">
        <div className="flex flex-wrap justify-between gap-2"><strong>{language === 'ar' ? refund.hotelNameAr : refund.hotelNameEn} · {sar(refund.amountHalalas,language)}</strong><Status value={refund.status} /></div>
        <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-7">{refund.reason}</p><p className="mt-2 text-sm font-bold text-teal">{refund.executionMode === 'simulation' ? t('محاكاة محلية — لم يتم تحريك أموال حقيقية', 'Local simulation — no real money moved') : t('لم ينفذ استرداد', 'No refund executed')}</p>
        <p className="mt-2 break-all font-mono text-xs" dir="ltr">{refund.reference || refund.id}</p>{refund.reconciliationNote && <p className="mt-3 whitespace-pre-wrap break-words text-sm">{refund.reconciliationNote}</p>}
        {['draft','uncertain'].includes(refund.status) && <details className="mt-4"><summary className="cursor-pointer font-bold text-teal">{t('مراجعة الإجراء', 'Review action')}</summary><RefundForm token={token} refund={refund} simulation={!!config.data?.simulationEnabled} refresh={list.refresh} /></details>}
      </article>)}
      {(mode === 'history' ? !list.data?.refunds?.length : !list.data?.payments?.length) && <Empty title={t('لا توجد سجلات', 'No records')} />}
    </div>}
    <Pager offset={offset} next={list.data?.pagination.nextOffset} busy={list.loading} onChange={setOffset} />
  </Panel>;
}
