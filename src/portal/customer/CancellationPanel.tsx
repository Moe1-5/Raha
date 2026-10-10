import { useState, type FormEvent } from 'react';
import { api } from '../api';
import { useLocale } from '../shared/Locale';
import { useAction, useResource } from '../shared/hooks';
import { Confirmation, GrowingTextarea } from '../shared/inputs';
import { Alert, Button, Field, Loading, Panel, Refresh, Status, field } from '../shared/ui';
import type { Cancellation } from '../shared/cancellation-types';

export function CancellationPanel({ bookingId, token, status, onChanged }: { bookingId: string; token: string; status: string; onChanged: () => void }) {
  const { t, language } = useLocale(), action = useAction();
  const list = useResource<{ requests: Cancellation[] }>(`/v1/bookings/${bookingId}/cancellations`, token);
  const [reason, setReason] = useState(''), [key, setKey] = useState(() => crypto.randomUUID()), [confirm, setConfirm] = useState<'request' | string | null>(null);
  const pending = list.data?.requests.find(r => r.status === 'pending');
  function submit(event: FormEvent) { event.preventDefault(); setConfirm('request'); }
  async function perform() {
    await action.run(async () => {
      if (confirm === 'request') {
        await api(`/v1/bookings/${bookingId}/cancellations`, { method: 'POST', token, idempotencyKey: key, body: { reason } });
      } else {
        await api(`/v1/bookings/${bookingId}/cancellations/${confirm}/withdraw`, { method: 'POST', token });
      }
      setReason(''); setKey(crypto.randomUUID()); setConfirm(null); list.refresh(); onChanged();
    }, t('تم تحديث طلب الإلغاء. لم يتم إصدار استرداد للدفع.', 'Cancellation request updated. No payment refund was issued.', 'İptal talebi güncellendi. Para iadesi yapılmadı.'));
  }
  return <Panel title={t('طلبات الإلغاء', 'Cancellation requests', 'İptal talepleri')}
    subtitle={t('الإلغاء يحتاج مراجعة الإدارة. تقديم الطلب لا يلغي الحجز ولا يسترد الدفع تلقائيًا.', 'Admin review is required. Submitting a request does not cancel the booking or automatically refund payment.', 'Talep yönetici incelemesi gerektirir; otomatik iptal veya iade yapmaz.')}
    action={<Refresh onClick={list.refresh} busy={list.loading} />}>
    <Alert>{list.error || action.error}</Alert><Alert success>{action.notice}</Alert>
    {list.loading ? <Loading /> : list.data && <>
      <div className="grid gap-3">
        {list.data.requests.map(request => <article key={request.id} className="rounded-2xl border border-coffee/10 p-4">
          <div className="flex flex-wrap items-center justify-between gap-2"><Status value={request.status} /><span className="text-xs text-coffee/60">{new Date(request.createdAt).toLocaleString(language)}</span></div>
          <p className="mt-3 whitespace-pre-wrap break-words text-sm leading-7">{request.reason}</p>
          {request.decisionNote && <div className="mt-3 rounded-xl bg-porcelain p-3 text-sm leading-7"><strong>{t('قرار الإدارة', 'Admin decision', 'Yönetici kararı')}</strong><p className="whitespace-pre-wrap break-words">{request.decisionNote}</p></div>}
          {request.status === 'pending' && <Button variant="secondary" className="mt-3" busy={action.busy} onClick={() => setConfirm(request.id)}>{t('سحب الطلب', 'Withdraw request', 'Talebi geri çek')}</Button>}
        </article>)}
      </div>
      {status === 'confirmed' && !pending ? <form onSubmit={submit} className="mt-5 grid gap-4">
        <Field label={t('سبب طلب الإلغاء', 'Reason for cancellation', 'İptal nedeni')}><GrowingTextarea className={field} required minLength={5} maxLength={2000} value={reason} onChange={event => { setReason(event.target.value); setKey(crypto.randomUUID()); }} /></Field>
        <Button type="submit" variant="secondary" busy={action.busy || !!action.retryAfter}>{t('طلب إلغاء الحجز', 'Request cancellation', 'İptal talebi gönder')}</Button>
      </form> : <p className="mt-4 text-sm leading-7 text-coffee/60">{pending ? t('حجزك ما زال بحالته الحالية حتى اتخاذ القرار. يمكنك سحب الطلب قبل المراجعة.', 'Your booking remains unchanged until a decision. You may withdraw the request before review.', 'Karar verilene kadar rezervasyon değişmez. İncelemeden önce talebi geri çekebilirsiniz.') : t('طلبات الإلغاء متاحة للحجوزات المؤكدة التي لم تسجل الوصول فقط. لأي تغيير آخر تواصل مع الدعم.', 'Cancellation requests are available only for confirmed bookings before check-in. Contact support for other changes.', 'İptal talepleri yalnızca giriş yapılmamış onaylı rezervasyonlar içindir.')}</p>}
    </>}
    {confirm && <Confirmation busy={action.busy} onCancel={() => setConfirm(null)} onConfirm={() => void perform()}
      title={confirm === 'request' ? t('إرسال طلب الإلغاء؟', 'Send cancellation request?', 'İptal talebi gönderilsin mi?') : t('سحب طلب الإلغاء؟', 'Withdraw cancellation request?', 'İptal talebi geri çekilsin mi?')}
      confirmLabel={confirm === 'request' ? t('تأكيد إرسال الطلب', 'Confirm request', 'Talebi onayla') : t('تأكيد سحب الطلب', 'Confirm withdrawal', 'Geri çekmeyi onayla')}>
      <Alert>{action.error}</Alert>{t('لن تتغير المدفوعات بهذا الإجراء. الحجز لا يُلغى إلا بعد موافقة الإدارة.', 'This action does not change payments. The booking is cancelled only after admin approval.', 'Bu işlem ödemeleri değiştirmez. İptal için yönetici onayı gerekir.')}
    </Confirmation>}
  </Panel>;
}
