import { useState, type FormEvent, type ReactNode } from 'react';
import { api, query, sar, type Pagination } from '../api';
import { useLocale } from '../shared/Locale';
import { useAction, useResource } from '../shared/hooks';
import { PasswordConfirmation, UpdateControls, GrowingTextarea } from '../shared/inputs';
import { Alert, Button, Empty, Field, Loading, Pager, Panel, Refresh, Status, field } from '../shared/ui';
import type { Cancellation } from '../shared/cancellation-types';
type Review = Cancellation & { bookingStatus: string; guestName: string; hotelNameAr: string; hotelNameEn: string; checkIn: string; checkOut: string; totalHalalas: number };

export function CancellationReview({ token, hotelId, onChanged, renderDetail }: { token: string; hotelId?: string; onChanged: () => void; renderDetail: (id: string) => ReactNode }) {
  const { t, language } = useLocale();
  const [status, setStatus] = useState('pending'), [offset, setOffset] = useState(0);
  const list = useResource<{ requests: Review[]; pagination: Pagination }>(`/v1/admin/cancellations?${query({ status, hotelId, limit: 20, offset })}`, token);
  return <Panel title={t('مراجعة طلبات الإلغاء', 'Cancellation review')} subtitle={t('الموافقة تلغي الحجز وتحرر الغرف فقط. مبلغ الاسترداد والدفع للفندق يحتاجان مراجعة مالية منفصلة.', 'Approval cancels the booking and releases rooms only. Refund amounts and hotel payouts need separate financial review.')} action={<Refresh onClick={list.refresh} busy={list.loading} />}>
    <Alert>{list.error}</Alert>
    <Field label={t('حالة الطلب', 'Request status')}><select className={field} value={status} onChange={e => { setStatus(e.target.value); setOffset(0); }}>
      <option value="">{t('الكل', 'All')}</option>
      <option value="pending">{t('قيد المراجعة', 'Pending review')}</option><option value="approved">{t('تمت الموافقة', 'Approved')}</option><option value="declined">{t('مرفوض', 'Declined')}</option><option value="withdrawn">{t('مسحوب', 'Withdrawn')}</option>
    </select></Field>
    <div className="mt-5 grid gap-4">
      {list.loading ? <Loading /> : !list.data?.requests.length ? <Empty title={t('لا توجد طلبات في هذه القائمة', 'No requests in this view')} /> : list.data.requests.map(request =>
        <ReviewCard key={request.id} request={request} token={token} language={language} renderDetail={renderDetail} onChanged={() => { list.refresh(); onChanged(); }} />)}
    </div>
    <Pager offset={offset} next={list.data?.pagination.nextOffset} busy={list.loading} onChange={setOffset} />
  </Panel>;
}
export function ReviewCard({ request, token, language, onChanged, renderDetail }: { request: Review; token: string; language: string; onChanged: () => void; renderDetail: (id: string) => ReactNode }) {
  const { t } = useLocale(), action = useAction();
  const [note, setNote] = useState(''), [decision, setDecision] = useState<'approved' | 'declined'>(request.bookingStatus === 'confirmed' ? 'approved' : 'declined'), [confirm, setConfirm] = useState(false), [details, setDetails] = useState(false);
  function submit(event: FormEvent) { event.preventDefault(); setConfirm(true); }
  function discard() {
    setNote('');setDecision(request.bookingStatus === 'confirmed' ? 'approved' : 'declined');setConfirm(false);
    action.setError('');action.setNotice('');
  }
  async function save(password: string) {
    await action.run(async () => {
      try {
        await api(`/v1/admin/cancellations/${request.id}/decision`, { method: 'POST', token, body: { status: decision, note, adminPassword: password } });
        setNote(''); setConfirm(false); onChanged();
      } finally { setConfirm(false); }
    }, t('تم تسجيل القرار. لم يتم استرداد أي مبلغ.', 'Decision recorded. No payment refund was issued.'));
    // Clear the confirmation after failure as credentials must be re-entered.
    setConfirm(false);
  }
  return <article className="rounded-2xl border border-coffee/10 p-5">
    <div className="flex flex-wrap justify-between gap-3"><div><h3 className="font-extrabold">{request.guestName}</h3><p className="mt-1 text-sm text-coffee/60">{language === 'ar' ? request.hotelNameAr : request.hotelNameEn}</p></div><Status value={request.status} /></div>
    <p className="mt-3 break-all font-mono text-xs" dir="ltr">{request.bookingId}</p>
    <p className="mt-2 text-xs text-coffee/60">{t('تاريخ الطلب', 'Requested')}: {new Date(request.createdAt).toLocaleString(language)}</p>
    <div className="mt-3 flex flex-wrap justify-between gap-3 text-sm"><span dir="ltr">{request.checkIn} → {request.checkOut}</span><span>{sar(request.totalHalalas, language as 'ar' | 'en' | 'tr')}</span><Status value={request.bookingStatus} /></div>
    <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-7">{request.reason}</p>
    <Button variant="secondary" className="mt-3" aria-expanded={details} onClick={() => setDetails(!details)}>{details ? t('إخفاء الحجز', 'Hide booking') : t('عرض الحجز', 'View booking')}</Button>
    {details && <div className="mt-4">{renderDetail(request.bookingId)}</div>}
    {request.decisionNote && <p className="mt-3 whitespace-pre-wrap break-words rounded-xl bg-porcelain p-3 text-sm leading-7">{request.decisionNote}</p>}
    <Alert>{action.error}</Alert><Alert success>{action.notice}</Alert>
    {request.status === 'pending' && <details className="mt-4 border-t border-coffee/10 pt-4"><summary className="cursor-pointer font-bold text-teal">{t('مراجعة واتخاذ قرار', 'Review and decide')}</summary>
      <form onSubmit={submit} className="mt-4 grid gap-4">
        <UpdateControls busy={action.busy || !!action.retryAfter || confirm} disabled={decision === 'approved' && request.bookingStatus !== 'confirmed'} onDiscard={discard} />
        <fieldset disabled={action.busy || confirm} className="contents">
        <Field label={t('القرار', 'Decision')}><select className={field} value={decision} onChange={e => setDecision(e.target.value as typeof decision)}><option value="approved" disabled={request.bookingStatus !== 'confirmed'}>{t('الموافقة على الإلغاء', 'Approve cancellation')}</option><option value="declined">{t('رفض الطلب', 'Decline request')}</option></select></Field>
        <Field label={t('سبب القرار (يظهر للعميل)', 'Decision reason (visible to customer)')}><GrowingTextarea className={field} required minLength={5} maxLength={2000} value={note} onChange={e => setNote(e.target.value)} /></Field>
        </fieldset>
      </form>
    </details>}
    {confirm && <PasswordConfirmation title={decision === 'approved' ? t('تأكيد إلغاء الحجز؟', 'Confirm booking cancellation?') : t('تأكيد رفض الطلب؟', 'Confirm declining request?')} busy={action.busy}
      onCancel={discard} onConfirm={password => void save(password)}>
      <p>{decision === 'approved' ? t('سيُلغى الحجز وتتاح الغرف للحجز مجددًا. المدفوعات وسجل التسوية لا يتغيران تلقائيًا.', 'The booking will be cancelled and rooms made available again. Payments and the settlement ledger are not automatically changed.') : t('سيبقى الحجز دون تغيير، وسيُحظر استرداد دفعته الأصلية. استرداد الدفعات الإضافية منفصل.', 'The booking stays unchanged and its original-payment refunds will be blocked. Extra-payment refunds remain separate.')}</p>
      <p className="mt-3 whitespace-pre-wrap break-words">{note}</p>
    </PasswordConfirmation>}
  </article>;
}
