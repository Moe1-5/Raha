import { useState, type FormEvent } from "react";
import { api, query, sar, type Pagination } from "../api";
import { useAction, useResource } from "../shared/hooks";
import { useLocale } from "../shared/Locale";
import {
  Alert,
  Button,
  Empty,
  Field,
  Loading,
  Pager,
  Panel,
  Refresh,
  Status,
  field,
} from "../shared/ui";
import type { OperationsProps } from "./types";
import { Refunds } from './Refunds';
import { Payouts } from './Payouts';
import { PasswordConfirmation, UpdateControls, GrowingTextarea } from '../shared/inputs';
import { operationsLocation, saveOperationsLocation, type FinanceTab } from '../shared/operations-location';
type Exception = {
  id: string;
  reason: string;
  status: string;
  guestName: string;
  guestEmail: string;
  paymentId: string;
  amountHalalas: number;
  resolutionNote?: string;
};
type Settlement = {
  id: string;
  bookingId: string;
  hotelName: string;
  grossHalalas: number;
  hotelShareHalalas: number | null;
  status: string;
  adminNote?: string;
  hotelNameAr: string;
  netHalalas: number;
  fundingKnown: boolean;
  payoutReserved: boolean;
  bookingStatus: string;
  settlementMode: string | null;
  externalReference: string | null;
};
function Resolution({
  item,
  token,
  refresh,
}: {
  item: Exception;
  token: string;
  refresh: () => void;
}) {
  const { t } = useLocale(),
    action = useAction(),
    [note, setNote] = useState("");
  return (
    <form
      className="mt-4 grid gap-3"
      onSubmit={(e) => {
        e.preventDefault();
        void action.run(async () => {
          await api(`/v1/admin/payment-exceptions/${item.id}/resolve`, {
            method: "POST",
            token,
            body: { note },
          });
          refresh();
        });
      }}
    >
      <Alert>{action.error}</Alert>
      <Field
        label={t(
          "ملاحظة المعالجة (لا تُصدر استردادًا)",
          "Resolution note (does not issue a refund)",
          "Çözüm notu (iade yapılmaz)",
        )}
      >
        <textarea
          className={field}
          minLength={10}
          maxLength={2000}
          required
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
      <Button type="submit" busy={action.busy}>
        {t(
          "تسجيل المعالجة فقط",
          "Record resolution only",
          "Yalnız çözümü kaydet",
        )}
      </Button>
    </form>
  );
}
export function SettlementEditor({
  item,
  token,
  refresh,
}: {
  item: Settlement;
  token: string;
  refresh: () => void;
}) {
  const { t } = useLocale(),
    action = useAction(),
    [share, setShare] = useState(
      item.hotelShareHalalas === null
        ? ""
        : String(item.hotelShareHalalas / 100),
    ),
    [note, setNote] = useState(""),
    [status, setStatus] = useState("recorded"),
    [ack, setAck] = useState(false);
  const [reference,setReference]=useState(''),[reconcile,setReconcile]=useState(false),[confirm,setConfirm]=useState(false);
  async function save(event: FormEvent) {
    event.preventDefault();
    if (!ack) return;
    setConfirm(true);
  }
  function discard() {
    setShare(item.hotelShareHalalas === null ? '' : String(item.hotelShareHalalas / 100)); setStatus('recorded');
    setNote('');setReference('');setAck(false);setReconcile(false);setConfirm(false);
    action.setError('');action.setNotice('');
  }
  async function perform(password: string) {
    await action.run(async () => {
      try {
      await api(`/v1/admin/settlements/${item.id}`, {
        method: "PATCH",
        token,
        body: {
          hotelShareHalalas: Math.round(Number(share) * 100),
          status,
          note,
          adminPassword:password,
          ...(status==='settled'?{externalReference:reference}:{}),
          ...(item.bookingStatus==='cancelled'?{reconcileCancellation:reconcile}:{}),
        },
      });
      refresh();
      setNote('');setReference('');setAck(false);setReconcile(false);
      } finally {setConfirm(false);}
    });
  }
  return (
    <form onSubmit={save} className="mt-5 grid gap-4">
      <UpdateControls busy={action.busy || !!action.retryAfter || confirm} disabled={!ack} onDiscard={discard} />
      <fieldset disabled={action.busy || confirm} className="contents">
      <Alert>{action.error}</Alert>
      <Field
        label={t("حصة الفندق (ريال)", "Hotel share (SAR)", "Otel payı (SAR)")}
      >
        <input
          className={field}
          required
          type="number"
          min={0}
          max={(item.fundingKnown?item.netHalalas:item.grossHalalas) / 100}
          step="0.01"
          value={share}
          onChange={(e) => setShare(e.target.value)}
        />
      </Field>
      <Field label={t("حالة السجل", "Ledger status", "Kayıt durumu")}>
        <select
          className={field}
          value={status}
          onChange={(e) => setStatus(e.target.value)}
        >
          <option value="recorded">
            {t("تحديد الحصة فقط", "Share recorded only", "Pay kaydı")}
          </option>
          <option value="settled">
            {t(
              "تسجيل تسوية تمت خارج النظام",
              "Record externally completed settlement",
              "Harici ödeme tamamlandı",
            )}
          </option>
        </select>
      </Field>
      <Field
        label={t(
          "ملاحظة / مرجع التسوية الخارجية",
          "Note / external settlement reference",
          "Not / harici ödeme referansı",
        )}
      >
        <GrowingTextarea
          className={field}
          required
          minLength={5}
          maxLength={2000}
          value={note}
          onChange={(e) => setNote(e.target.value)}
        />
      </Field>
      <label className="flex gap-3 text-sm leading-7">
        {status==='settled' && <span className="sr-only">{t('تسوية خارجية','External settlement')}</span>}
        <input
          required
          type="checkbox"
          checked={ack}
          onChange={(e) => setAck(e.target.checked)}
          className="mt-1 h-5 w-5 shrink-0 accent-teal"
        />
        {t(
          "أفهم أن هذا تحديث للسجل فقط، ولا يُحوّل أموالاً. التسوية النهائية لا يمكن تعديلها.",
          "This only updates the ledger; it does not transfer money. Settled entries are immutable.",
          "Bu işlem para göndermez. Tamamlanan kayıt değiştirilemez.",
        )}
      </label>
      {status==='settled' && <Field label={t('مرجع التحويل الخارجي (سجل يدوي، ليس تحققًا بنكيًا)','External transfer reference (operator record, not bank verification)')}><input className={field} required minLength={5} maxLength={100} value={reference} onChange={e=>setReference(e.target.value)} /></Field>}
      {item.bookingStatus==='cancelled' && <label className="flex gap-3 text-sm leading-7"><input type="checkbox" checked={reconcile} onChange={e=>setReconcile(e.target.checked)} />{t('راجعت سياسة الإلغاء وحصة الفندق المعتمدة، ووضحت الدليل في الملاحظة.','I reviewed the cancellation policy and approved hotel share, with evidence in the note.')}</label>}
      </fieldset>
      {confirm && <PasswordConfirmation title={t('تأكيد تحديث السجل المالي؟','Confirm financial ledger update?')} busy={action.busy} onCancel={discard} onConfirm={password=>void perform(password)}>{t('هذا يسجل الحصة أو تسوية خارجية فقط. لا يحول أموالًا ولا يتحقق من البنك. السجل المسوى غير قابل للتعديل.','This records an allocation or external settlement only. It does not transfer money or verify a bank. Settled entries are immutable.')}</PasswordConfirmation>}
    </form>
  );
}
export function Finance({ token, hotelId }: OperationsProps) {
  const { t, language } = useLocale(),
    [mode, updateMode] = useState<FinanceTab>(()=>operationsLocation(location.search,true).financeTab),
    [offset, setOffset] = useState(0),
    [status, setStatus] = useState("");
  function setMode(value:FinanceTab){updateMode(value);saveOperationsLocation(true,{financeTab:value});}
  const endpoint = mode === "exceptions" ? "payment-exceptions" : "settlements",
    list = useResource<{
      exceptions?: Exception[];
      settlements?: Settlement[];
      pagination: Pagination;
    }>(
      mode === 'refunds' || mode === 'payouts' ? null : `/v1/admin/${endpoint}?${query({ status, hotelId: mode === "settlements" ? hotelId : undefined, limit: 20, offset })}`,
      token,
    );
  return (
    <Panel
      title={t(
        "مراجعة الدفع والتسويات",
        "Payment review & settlements",
        "Ödeme incelemesi ve kayıtlar",
      )}
      subtitle={t(
        "المدفوعات تصل إلى رحلة الراحة. راجع المسودات والسجل؛ تحريك الأموال الحقيقية معطل.",
        "Raha receives customer payments. Review drafts and the ledger; real money execution is disabled.",
        "Ödemeleri Raha alır. Bu kontroller iade veya otomatik ödeme yapmaz.",
      )}
      action={<Refresh onClick={list.refresh} busy={list.loading} />}
    >
      <Alert>{list.error}</Alert>
      <div className="mb-5 flex flex-wrap gap-2">
        <Button variant={mode==='payouts'?'primary':'secondary'} onClick={()=>{setMode('payouts');setOffset(0);setStatus('');}}>{t('دفعات الفنادق','Hotel payout batches')}</Button>
        <Button variant={mode === 'refunds' ? 'primary' : 'secondary'} onClick={() => { setMode('refunds'); setOffset(0); setStatus(''); }}>{t('الاستردادات', 'Refunds')}</Button>
        <Button
          variant={mode === "exceptions" ? "primary" : "secondary"}
          onClick={() => {
            setMode("exceptions");
            setOffset(0);
            setStatus("");
          }}
        >
          {t("استثناءات الدفع", "Payment exceptions", "Ödeme istisnaları")}
        </Button>
        <Button
          variant={mode === "settlements" ? "primary" : "secondary"}
          onClick={() => {
            setMode("settlements");
            setOffset(0);
            setStatus("");
          }}
        >
          {t("سجل التسويات", "Settlement ledger", "Ödeme kayıtları")}
        </Button>
      </div>
      {mode === 'payouts' ? <Payouts key={hotelId} token={token} hotelId={hotelId} /> : mode === 'refunds' ? <Refunds key={hotelId} token={token} hotelId={hotelId} /> : <><Field label={t("فلتر الحالة", "Status filter", "Durum filtresi")}>
        <select
          className={field + " mb-6"}
          value={status}
          onChange={(e) => {
            setStatus(e.target.value);
            setOffset(0);
          }}
        >
          <option value="">{t("الكل", "All", "Tümü")}</option>
          {(mode === "exceptions"
            ? ["open", "resolved"]
            : ["pending", "recorded", "settled"]
          ).map((s) => (
            <option key={s} value={s}>
              {s}
            </option>
          ))}
        </select>
      </Field>
      {list.loading ? (
        <Loading />
      ) : mode === "exceptions" ? (
        list.data?.exceptions?.length ? (
          <div className="grid gap-4">
            {list.data.exceptions.map((item) => (
              <article
                key={item.id}
                className="rounded-2xl border border-coffee/10 p-5"
              >
                <div className="flex flex-wrap justify-between gap-3">
                  <strong>{item.guestName}</strong>
                  <Status value={item.status} />
                </div>
                <p className="mt-3 text-sm">
                  {item.reason} · {sar(item.amountHalalas, language)}
                </p>
                <p className="mt-2 break-all font-mono text-xs" dir="ltr">
                  {item.paymentId}
                </p>
                {item.status === "open" ? (
                  <Resolution
                    item={item}
                    token={token}
                    refresh={list.refresh}
                  />
                ) : (
                  <p className="mt-3 whitespace-pre-wrap text-sm">
                    {item.resolutionNote}
                  </p>
                )}
              </article>
            ))}
          </div>
        ) : (
          <Empty
            title={t(
              "لا توجد استثناءات دفع",
              "No payment exceptions",
              "Ödeme istisnası yok",
            )}
          />
        )
      ) : list.data?.settlements?.length ? (
        <div className="grid gap-4">
          {list.data.settlements.map((item) => (
            <article
              key={item.id}
              className="rounded-2xl border border-coffee/10 p-5"
            >
              <div className="flex flex-wrap justify-between gap-3">
                <strong>{language==='ar'?item.hotelNameAr:item.hotelName}</strong>
                <Status value={item.status} />
              </div>
              <p className="mt-3 text-sm">
                {t("الإجمالي", "Gross", "Toplam")}:{" "}
                {sar(item.grossHalalas, language)} ·{" "}
                {t("حصة الفندق", "Hotel share", "Otel payı")}:{" "}
                {item.hotelShareHalalas === null
                  ? "—"
                  : sar(item.hotelShareHalalas, language)}
              </p>
              <p className="mt-2 break-all font-mono text-xs" dir="ltr">
                {item.bookingId}
              </p>
              <p className="mt-3 text-sm leading-7">{item.fundingKnown?t('الرصيد بعد الاستردادات والحجوزات: ','Balance after refunds and reservations: ')+sar(item.netHalalas,language):t('تمويل غير محدد — يلزم مراجعة مالية.','Unknown funding — financial reconciliation required.')}{item.payoutReserved?' · '+t('الحصة محجوزة لدفعة فندق','Share reserved by hotel payout'):''}{item.settlementMode==='simulation'?' · '+t('تسوية تجريبية فقط، لم يحول مبلغ حقيقي','Simulated settlement only; no real transfer'):item.settlementMode==='external_record'?' · '+t('سجل خارجي يدوي، غير متحقق بنكيًا','Operator-reported external record, not bank-verified'):''}</p>
              {item.externalReference && <p className="mt-2 break-all font-mono text-xs" dir="ltr">{item.externalReference}</p>}
              {item.status !== "settled" && !item.payoutReserved ? (
                <details className="mt-4">
                  <summary className="cursor-pointer text-sm font-bold text-teal">
                    {t("تحديث السجل", "Update ledger", "Kaydı güncelle")}
                  </summary>
                  <SettlementEditor
                    item={item}
                    token={token}
                    refresh={list.refresh}
                  />
                </details>
              ) : (
                <p className="mt-3 whitespace-pre-wrap text-sm">
                  {item.adminNote}
                </p>
              )}
            </article>
          ))}
        </div>
      ) : (
        <Empty
          title={t(
            "لا توجد تسويات مسجلة",
            "No settlement entries",
            "Henüz ödeme kaydı yok",
          )}
        />
      )}
      <Pager
        offset={offset}
        next={list.data?.pagination.nextOffset}
        busy={list.loading}
        onChange={setOffset}
      />
      </>}
    </Panel>
  );
}
