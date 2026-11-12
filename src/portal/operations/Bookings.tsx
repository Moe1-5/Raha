import { useState } from "react";
import { BedDouble, CalendarDays, CreditCard, Users } from "lucide-react";
import {
  api,
  localDay,
  query,
  sar,
  type Booking,
  type Pagination,
} from "../api";
import { useLocale } from "../shared/Locale";
import { useAction, useResource } from "../shared/hooks";
import {
  Alert,
  Button,
  Empty,
  Field,
  Loading,
  Metric,
  Pager,
  Panel,
  Refresh,
  Status,
  field,
} from "../shared/ui";
import type { OperationsProps } from "./types";
import { CancellationReview } from './Cancellations';
import { WhatsAppReservations } from './WhatsAppReservations';
type Detail = {
  booking: Booking;
  nights: { date: string; priceHalalas: number }[];
  payments: {
    id: string;
    provider: string;
    providerReference: string;
    status: string;
    amountHalalas: number;
  }[];
  settlement: { status: string } | null;
};
type Report = {
  totals: {
    bookings: number;
    confirmedGrossHalalas: number;
    allocatedHotelShareHalalas: number;
    manuallySettledHotelShareHalalas: number;
    unallocatedSettlements: number;
  };
  hotels: {
    hotelId: string;
    hotelName: string;
    bookings: number;
    confirmedGrossHalalas: number;
  }[];
};
export function BookingDetail({ id, token }: { id: string; token: string }) {
  const { t, language } = useLocale(),
    detail = useResource<Detail>(`/v1/admin/bookings/${id}`, token);
  return (
    <Panel title={t("تفاصيل الحجز", "Booking detail", "Rezervasyon detayı")}>
      <Alert>{detail.error}</Alert>
      {detail.loading ? (
        <Loading />
      ) : (
        detail.data && (
          <>
            <dl className="portal-details">
              <dt>{t("المرجع", "Reference", "Numara")}</dt>
              <dd className="break-all font-mono text-xs" dir="ltr">
                {detail.data.booking.id}
              </dd>
              <dt>{t("الفندق", "Hotel", "Otel")}</dt>
              <dd>{detail.data.booking.hotelName}</dd>
              <dt>{t("الضيف", "Guest", "Misafir")}</dt>
              <dd>{detail.data.booking.guestName}</dd>
              <dt>{t("الهاتف", "Phone", "Telefon")}</dt>
              <dd dir="ltr">{detail.data.booking.guestPhone}</dd>
              <dt>{t("البريد", "Email", "E-posta")}</dt>
              <dd className="break-all" dir="ltr">
                {detail.data.booking.guestEmail}
              </dd>
              <dt>{t("الإجمالي", "Total", "Toplam")}</dt>
              <dd>{sar(detail.data.booking.totalHalalas || 0, language)}</dd>
              {!!detail.data.booking.discountHalalas&&<><dt>{t('قبل الخصم','Before discount','İndirim öncesi')}</dt><dd>{sar(detail.data.booking.subtotalHalalas||0,language)}</dd><dt>{t('رمز الخصم','Discount code','İndirim kodu')}</dt><dd>{detail.data.booking.discountCode} · −{sar(detail.data.booking.discountHalalas,language)}</dd></>}
            </dl>
            <div className="mt-5 grid gap-3">
              {detail.data.nights.map((n) => (
                <div
                  key={n.date}
                  className="flex justify-between gap-3 rounded-xl bg-porcelain p-3 text-sm"
                >
                  <span dir="ltr">{n.date}</span>
                  <strong>{sar(n.priceHalalas, language)}</strong>
                </div>
              ))}
              {detail.data.payments.map((p) => (
                <div
                  key={p.id}
                  className="rounded-xl border border-coffee/10 p-3 text-sm"
                >
                  <div className="flex flex-wrap justify-between gap-2">
                    <strong>
                      {p.provider} · {sar(p.amountHalalas, language)}
                    </strong>
                    <Status value={p.status} />
                  </div>
                  <p className="mt-2 break-all font-mono text-xs">
                    {p.providerReference}
                  </p>
                </div>
              ))}
            </div>
          </>
        )
      )}
    </Panel>
  );
}
export function Bookings(props: OperationsProps) {
  const { t, language } = useLocale(),
    admin = props.role === "admin",
    action = useAction();
  const [from, setFrom] = useState(localDay()),
    [to, setTo] = useState(localDay(30)),
    [kind, setKind] = useState<"arrivals" | "departures">("arrivals"),
    [status, setStatus] = useState(""),
    [offset, setOffset] = useState(0),
    [selected, setSelected] = useState("");
  const [view, setView] = useState<'bookings' | 'cancellations' | 'whatsapp'>('bookings');
  const path = admin
    ? `/v1/admin/bookings?${query({ from, to, hotelId: props.hotelId, status, limit: 20, offset })}`
    : props.hotelId
      ? `/v1/staff/hotels/${props.hotelId}/stays?${query({ date: from, kind, limit: 20, offset })}`
      : null;
  const list = useResource<{ bookings: Booking[]; pagination: Pagination }>(
    path,
    props.token,
  );
  async function stay(b: Booking, operation: string) {
    await action.run(
      async () => {
        await api(
          `/v1/staff/hotels/${props.hotelId}/bookings/${b.id}/${operation}`,
          { method: "POST", token: props.token },
        );
        list.refresh();
      },
      t("تم تحديث الإقامة.", "Stay updated.", "Konaklama güncellendi."),
    );
  }
  return (
    <div className="grid gap-6">
      <Alert>{action.error || list.error}</Alert>
      <Alert success>{action.notice}</Alert>
      {admin && <div className="flex flex-wrap gap-2" aria-label={t('قوائم الحجوزات', 'Reservation views')}>
        <Button variant={view === 'bookings' ? 'primary' : 'secondary'} aria-pressed={view === 'bookings'} onClick={() => setView('bookings')}>{t('الحجوزات', 'Reservations')}</Button>
        <Button variant={view === 'cancellations' ? 'primary' : 'secondary'} aria-pressed={view === 'cancellations'} onClick={() => setView('cancellations')}>{t('طلبات الإلغاء', 'Cancellation requests')}</Button>
        <Button variant={view === 'whatsapp' ? 'primary' : 'secondary'} aria-pressed={view === 'whatsapp'} onClick={() => setView('whatsapp')}>{t('طلبات واتساب', 'WhatsApp requests')}</Button>
      </div>}
      {admin && view === 'whatsapp' ? <WhatsAppReservations key={props.hotelId} token={props.token} hotelId={props.hotelId} onConfirmed={id => {
        setSelected(id);
        setView('bookings');
        list.refresh();
      }} /> : admin && view === 'cancellations' ? <CancellationReview token={props.token} hotelId={props.hotelId} onChanged={list.refresh}
        renderDetail={id => <BookingDetail id={id} token={props.token} />} /> : <>
      <Panel
        title={
          admin
            ? t("الحجوزات", "Reservations", "Rezervasyonlar")
            : t(
                "وصول ومغادرة الضيوف",
                "Guest arrivals & departures",
                "Misafir giriş ve çıkışları",
              )
        }
        action={<Refresh onClick={list.refresh} busy={list.loading} />}
      >
        <div className="mb-6 grid gap-4 sm:grid-cols-2 xl:grid-cols-3">
          <Field
            label={
              admin
                ? t("من تاريخ الوصول", "From stay date", "Başlangıç tarihi")
                : t(
                    "يوم العمليات (توقيت السعودية)",
                    "Operations date (Saudi time)",
                    "İşlem günü (Suudi saati)",
                  )
            }
          >
            <input
              className={field}
              type="date"
              value={from}
              onChange={(e) => {
                setFrom(e.target.value);
                setOffset(0);
              }}
            />
          </Field>
          {admin ? (
            <>
              <Field label={t("حتى تاريخ", "Through date", "Bitiş tarihi")}>
                <input
                  className={field}
                  type="date"
                  min={from}
                  value={to}
                  onChange={(e) => {
                    setTo(e.target.value);
                    setOffset(0);
                  }}
                />
              </Field>
              <Field
                label={t("حالة الحجز", "Booking status", "Rezervasyon durumu")}
              >
                <select
                  className={field}
                  value={status}
                  onChange={(e) => {
                    setStatus(e.target.value);
                    setOffset(0);
                  }}
                >
                  <option value="">
                    {t("كل الحالات", "All statuses", "Tüm durumlar")}
                  </option>
                  {["confirmed", "checked_in", "checked_out", "no_show", "cancelled"].map(
                    (s) => (
                      <option key={s} value={s}>
                        {({ confirmed: t('مؤكد', 'Confirmed'), checked_in: t('تم الوصول', 'Checked in'), checked_out: t('تمت المغادرة', 'Checked out'), no_show: t('لم يصل', 'No show'), cancelled: t('ملغى', 'Cancelled') } as Record<string, string>)[s]}
                      </option>
                    ),
                  )}
                </select>
              </Field>
            </>
          ) : (
            <Field label={t("القائمة", "Guest list", "Misafir listesi")}>
              <select
                className={field}
                value={kind}
                onChange={(e) => {
                  setKind(e.target.value as typeof kind);
                  setOffset(0);
                }}
              >
                <option value="arrivals">
                  {t("الوصول", "Arrivals", "Girişler")}
                </option>
                <option value="departures">
                  {t("المغادرة", "Departures", "Çıkışlar")}
                </option>
              </select>
            </Field>
          )}
        </div>
        {list.loading ? (
          <Loading />
        ) : !list.data?.bookings.length ? (
          <Empty
            title={t(
              "لا توجد حجوزات في هذه القائمة",
              "No bookings in this view",
              "Bu görünümde rezervasyon yok",
            )}
            body={t(
              "جرّب تاريخًا أو فلترًا آخر.",
              "Try another date or filter.",
              "Başka tarih veya filtre deneyin.",
            )}
          />
        ) : (
          <div className="grid gap-4">
            {list.data.bookings.map((b) => (
              <article
                key={b.id}
                className="rounded-2xl border border-coffee/10 p-5"
              >
                <div className="flex flex-wrap justify-between gap-3">
                  <div>
                    <h3 className="font-extrabold">{b.guestName}</h3>
                    <p className="mt-1 text-sm text-coffee/60">
                      {b.hotelName || b.roomTypeName}
                    </p>
                  </div>
                  <Status value={b.status} />
                </div>
                <div className="mt-5 grid gap-3 text-sm sm:grid-cols-2 lg:grid-cols-3">
                  <span className="flex items-center gap-2">
                    <CalendarDays size={16} />
                    <span dir="ltr">
                      {b.checkIn} → {b.checkOut}
                    </span>
                  </span>
                  <span className="flex items-center gap-2">
                    <Users size={16} />
                    {b.rooms} {t("غرف", "rooms", "oda")} · {b.guests}{" "}
                    {t("ضيوف", "guests", "misafir")}
                  </span>
                  <span dir="ltr">
                    {admin ? sar(b.totalHalalas || 0, language) : b.guestPhone}
                  </span>
                </div>
                <p
                  className="mt-3 break-all font-mono text-xs text-coffee/45"
                  dir="ltr"
                >
                  {b.id}
                </p>
                <div className="mt-4 flex flex-wrap gap-2">
                  {admin ? (
                    <Button
                      variant="secondary"
                      aria-expanded={selected === b.id}
                      aria-controls={`booking-${b.id}`}
                      onClick={() => setSelected(selected === b.id ? "" : b.id)}
                    >
                      {selected === b.id ? t("إخفاء التفاصيل", "Hide details") : t("عرض التفاصيل", "View details", "Detayları görüntüle")}
                    </Button>
                  ) : (
                    <>
                      {b.status === "confirmed" && (
                        <>
                          <Button
                            busy={action.busy}
                            disabled={
                              from > localDay() || b.checkIn > localDay()
                            }
                            onClick={() => void stay(b, "check-in")}
                          >
                            {t("تسجيل الوصول", "Check in", "Giriş yap")}
                          </Button>
                          <Button
                            variant="secondary"
                            busy={action.busy}
                            disabled={b.checkIn >= localDay()}
                            onClick={() => void stay(b, "no-show")}
                          >
                            {t("لم يصل", "Mark no-show", "Gelmedi")}
                          </Button>
                        </>
                      )}
                      {b.status === "checked_in" && (
                        <Button
                          busy={action.busy}
                          onClick={() => void stay(b, "check-out")}
                        >
                          {t("تسجيل المغادرة", "Check out", "Çıkış yap")}
                        </Button>
                      )}
                    </>
                  )}
                </div>
                {admin && selected === b.id && <div id={`booking-${b.id}`} className="mt-5"><BookingDetail id={b.id} token={props.token} /></div>}
              </article>
            ))}
          </div>
        )}
        <Pager
          offset={offset}
          next={list.data?.pagination.nextOffset}
          busy={list.loading}
          onChange={setOffset}
        />
      </Panel>
      </>}
    </div>
  );
}
export function Overview(props: OperationsProps) {
  const { t, language } = useLocale(),
    [from, setFrom] = useState(localDay(-6)),
    [to, setTo] = useState(localDay());
  const report = useResource<Report>(
    props.role === "admin"
      ? `/v1/admin/reports?${query({ from, to, hotelId: props.hotelId })}`
      : null,
    props.token,
  );
  if (props.role !== "admin") return <Bookings {...props} />;
  return (
    <div className="grid gap-6">
      <Panel
        title={t(
          "صورة واضحة لأعمالك",
          "A clear view of your business",
          "İşletmenize net bir bakış",
        )}
        subtitle={t(
          "الإحصاءات تعتمد تاريخ إنشاء الحجز بتوقيت السعودية. الإجمالي هو مبلغ الحجز الأصلي بما فيه الملغى، وليس صافي المدفوعات أو كشفًا بنكيًا.",
          "Reports use booking-created dates in Saudi time. Gross is the original booking amount, including cancelled bookings—not net payments or a bank statement.",
          "Raporlar Suudi saatinde rezervasyon oluşturma tarihine dayanır.",
        )}
        action={<Refresh onClick={report.refresh} busy={report.loading} />}
      >
        <div className="grid gap-4 sm:grid-cols-2">
          <Field label={t("من تاريخ", "From", "Başlangıç")}>
            <input
              className={field}
              type="date"
              value={from}
              onChange={(e) => setFrom(e.target.value)}
            />
          </Field>
          <Field label={t("حتى تاريخ", "Through", "Bitiş")}>
            <input
              className={field}
              type="date"
              min={from}
              value={to}
              onChange={(e) => setTo(e.target.value)}
            />
          </Field>
        </div>
      </Panel>
      <Alert>{report.error}</Alert>
      {report.loading ? (
        <Loading />
      ) : (
        report.data && (
          <>
            <div className="grid gap-4 sm:grid-cols-2 xl:grid-cols-4">
              <Metric
                label={t(
                  "الحجوزات المسجلة",
                  "Recorded bookings",
                  "Kayıtlı rezervasyonlar",
                )}
                value={report.data.totals.bookings}
                icon={BedDouble}
              />
              <Metric
                label={t(
                  "إجمالي الحجوزات",
                  "Booking gross",
                  "Rezervasyon toplamı",
                )}
                value={sar(report.data.totals.confirmedGrossHalalas, language)}
                icon={CreditCard}
              />
              <Metric
                label={t(
                  "حصة الفنادق المحددة",
                  "Allocated hotel share",
                  "Belirlenen otel payı",
                )}
                value={sar(
                  report.data.totals.allocatedHotelShareHalalas,
                  language,
                )}
                icon={Users}
              />
              <Metric
                label={t(
                  "تسويات غير محددة",
                  "Unallocated entries",
                  "Belirlenmemiş kayıtlar",
                )}
                value={report.data.totals.unallocatedSettlements}
                icon={CalendarDays}
              />
            </div>
            <Panel title={t("حسب الفندق", "By hotel", "Otele göre")}>
              {report.data.hotels.length ? (
                <div className="grid gap-3">
                  {report.data.hotels.map((h) => (
                    <div
                      key={h.hotelId}
                      className="flex flex-wrap items-center justify-between gap-3 rounded-2xl bg-porcelain p-5"
                    >
                      <strong>{h.hotelName}</strong>
                      <span className="text-sm">
                        {h.bookings} · {sar(h.confirmedGrossHalalas, language)}
                      </span>
                    </div>
                  ))}
                </div>
              ) : (
                <Empty
                  title={t(
                    "لا توجد حجوزات مسجلة لهذه الفترة",
                    "No bookings recorded for this period",
                    "Bu dönemde kayıt yok",
                  )}
                />
              )}
            </Panel>
          </>
        )
      )}
    </div>
  );
}
