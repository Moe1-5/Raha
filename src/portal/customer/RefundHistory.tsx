import { sar } from '../api';
import { useLocale } from '../shared/Locale';
import { useResource } from '../shared/hooks';
import { Alert, Loading, Panel, Refresh, Status } from '../shared/ui';

type RefundSummary = { fundingKnown: boolean; originalHalalas?: number; refundedHalalas?: number; refunds: { id: string; amountHalalas: number; status: string; executionMode: string; reference: string; updatedAt: string }[] };
export function RefundHistory({ bookingId, token }: { bookingId: string; token: string }) {
  const { t, language } = useLocale(), list = useResource<RefundSummary>(`/v1/bookings/${bookingId}/refunds`, token);
  return <Panel title={t('سجل استرداد الدفع', 'Payment refund history', 'Ödeme iade geçmişi')} action={<Refresh onClick={list.refresh} busy={list.loading} />}>
    <Alert>{list.error}</Alert>{list.loading ? <Loading /> : list.data && <>
      <p className="text-sm leading-7">{t('الإلغاء والاسترداد إجراءان منفصلان. نتائج المحاكاة ليست استردادات بنكية حقيقية.', 'Cancellation and refund are separate. Simulation results are not real bank refunds.', 'İptal ve iade ayrı işlemlerdir. Simülasyon gerçek banka iadesi değildir.')}</p>
      {list.data.refunds.map(refund => <article key={refund.id} className="mt-4 min-w-0 rounded-2xl border border-coffee/10 p-4">
        <div className="flex flex-wrap justify-between gap-2"><strong>{sar(refund.amountHalalas,language)}</strong><Status value={refund.status} /></div>
        <p className="mt-3 text-sm font-bold text-teal">{t('محاكاة محلية فقط — لا يوجد تحويل مالي', 'Local simulation only — no money transfer', 'Yalnız yerel simülasyon — para aktarılmaz')}</p>
        <p dir="ltr" className="mt-2 break-all font-mono text-xs">{refund.reference}</p><p className="mt-2 text-xs text-coffee/60">{new Date(refund.updatedAt).toLocaleString(language)}</p>
      </article>)}
      {!list.data.refunds.length && <p className="mt-4 text-sm text-coffee/60">{list.data.fundingKnown ? t('لا توجد نتائج استرداد مسجلة بعد.', 'No refund results recorded yet.', 'Henüz iade sonucu yok.') : t('يحتاج سجل الدفعة مراجعة الدعم؛ لا نفترض نتيجة استرداد.', 'Payment history needs support review; no refund result is assumed.', 'Ödeme geçmişi destek incelemesi gerektirir.')}</p>}
    </>}
  </Panel>;
}
