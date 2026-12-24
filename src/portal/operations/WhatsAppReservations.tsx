import { useState } from "react";
import { api, isUuid, query, sar, type Booking, type Pagination } from "../api";
import { useLocale } from "../shared/Locale";
import { useAction, useResource } from "../shared/hooks";
import { Confirmation } from "../shared/inputs";
import { Alert, Button, Empty, Field, Loading, Pager, Panel, Refresh, field } from "../shared/ui";

export function WhatsAppReservations({ token, hotelId, onConfirmed }: {
  token: string;
  hotelId?: string;
  onConfirmed: (id: string) => void;
}) {
  const { t, language } = useLocale();
  const action = useAction();
  const [search, setSearch] = useState("");
  const [reference, setReference] = useState("");
  const [offset, setOffset] = useState(0);
  const [selected, setSelected] = useState<Booking | null>(null);
  const list = useResource<{ reservations: Booking[]; pagination: Pagination }>(
    `/v1/admin/whatsapp-reservations?${query({ hotelId, reference, offset, limit: 20 })}`, token,
  );
  async function confirm() {
    if (!selected) return;
    await action.run(async () => {
      const result = await api<{ bookingId: string }>(`/v1/admin/whatsapp-reservations/${selected.id}/confirm`, { method: "POST", token, body: {} });
      setSelected(null);
      list.refresh();
      onConfirmed(result.bookingId);
    });
  }

  return (
    <Panel title={t("طلبات واتساب", "WhatsApp requests", "WhatsApp talepleri")}
      action={<Refresh onClick={list.refresh} busy={list.loading} />}>
      <form className="mb-5 flex flex-wrap items-end gap-3" onSubmit={event => {
        event.preventDefault();
        setReference(search.trim());
        setOffset(0);
      }}>
        <Field label={t("مرجع الطلب", "Request reference", "Talep referansı")}>
          <input className={field} value={search} dir="ltr" onChange={event => setSearch(event.target.value)} />
        </Field>
        <Button type="submit" variant="secondary" disabled={!!search.trim() && !isUuid(search.trim())}>
          {t("بحث", "Search", "Ara")}
        </Button>
      </form>
      <Alert>{action.error || list.error}</Alert>
      {list.loading ? <Loading /> : list.data && (
        <>
          {list.data.reservations.length === 0 && <Empty title={t("لا توجد طلبات", "No pending requests", "Bekleyen talep yok")} />}
          <div className="grid gap-4">
            {list.data.reservations.map(booking => (
              <article key={booking.id} className="rounded-2xl border border-coffee/10 p-4">
                <p className="font-bold">{booking.hotelName} · {booking.roomTypeName}</p>
                <p className="break-all text-sm">{booking.guestName} · <bdi>{booking.guestPhone}</bdi> · <bdi>{booking.guestEmail}</bdi></p>
                <p className="text-sm"><bdi>{booking.checkIn} → {booking.checkOut}</bdi> · {booking.rooms} / {booking.guests} · {sar(booking.totalHalalas ?? 0, language)}</p>
                <p className="my-3 break-all font-mono text-xs" dir="ltr">{booking.id}</p>
                <Button disabled={action.busy} onClick={() => { action.setError(""); setSelected(booking); }}>
                  {t("تأكيد الحجز", "Confirm reservation", "Rezervasyonu onayla")}
                </Button>
              </article>
            ))}
          </div>
          <Pager offset={offset} next={list.data.pagination.nextOffset} busy={list.loading} onChange={setOffset} />
        </>
      )}
      {selected && <Confirmation
        title={t("تأكيد الحجز؟", "Confirm reservation?", "Rezervasyon onaylansın mı?")}
        busy={action.busy} variant="primary"
        confirmLabel={t("تأكيد الحجز وإرسال الإشعارات", "Confirm and send notifications", "Onayla ve bildirimleri gönder")}
        cancelLabel={t("رجوع", "Go back", "Geri dön")}
        onCancel={() => { action.setError(""); setSelected(null); }}
        onConfirm={() => void confirm()}>
        <Alert>{action.error}</Alert>
        <p>{t("هل اتفقت مع الضيف على الدفع وأصبحت جاهزًا لتأكيد الحجز؟",
          "Have you agreed payment arrangements with the guest and are you ready to confirm?",
          "Misafirle ödeme konusunda anlaştınız mı ve rezervasyonu onaylamaya hazır mısınız?")}</p>
        <div className="mt-4 rounded-2xl bg-porcelain p-4">
          <p className="font-bold">{selected.hotelName} · {selected.roomTypeName}</p>
          <p className="break-words">{selected.guestName}</p>
          <p><bdi>{selected.checkIn}</bdi> — <bdi>{selected.checkOut}</bdi></p>
          <p className="font-bold">{sar(selected.totalHalalas ?? 0, language)}</p>
          <p className="break-all font-mono text-xs" dir="ltr">{selected.id}</p>
        </div>
        <p className="mt-4">{t("عند التأكيد يُرسل إشعار للعميل وجهات الاتصال المفعّلة في الفندق.",
          "Confirmation sends a notice to the guest and the hotel's enabled email contacts.",
          "Onay, misafire ve otelin etkin e-posta kişilerine bildirim gönderir.")}</p>
      </Confirmation>}
    </Panel>
  );
}
