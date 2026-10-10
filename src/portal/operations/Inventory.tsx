import { useEffect, useState, type FormEvent } from "react";
import { CalendarDays } from "lucide-react";
import { api, localDay, sar } from "../api";
import { useAction, useResource } from "../shared/hooks";
import { useLocale } from "../shared/Locale";
import {
  Alert,
  Button,
  Empty,
  Field,
  Loading,
  Panel,
  Refresh,
  field,
} from "../shared/ui";
import type { InventoryDay, OperationsProps, RoomsResponse } from "./types";
import { emptyInventoryEntry, validInventoryEntry } from "./inventory-entry";
export function Inventory({ token, role, hotelId }: OperationsProps) {
  const { t, name, language } = useLocale(),
    admin = role === "admin",
    action = useAction();
  const [from, setFrom] = useState(""),
    [to, setTo] = useState(""),
    [roomId, setRoomId] = useState(""),
    [allotment, setAllotment] = useState(""),
    [price, setPrice] = useState(""),
    [blocked, setBlocked] = useState("");
  const [calendarRange, setCalendarRange] = useState({
    from: localDay(),
    to: localDay(6),
  });
  const base = admin
    ? `/v1/admin/hotels/${hotelId}`
    : `/v1/staff/hotels/${hotelId}`;
  const rooms = useResource<RoomsResponse>(
      hotelId ? `${base}/room-types` : null,
      token,
    ),
    calendar = useResource<{ days: InventoryDay[] }>(
      hotelId && calendarRange.from && calendarRange.to
        ? `${base}/inventory?from=${calendarRange.from}&to=${calendarRange.to}`
        : null,
      token,
    );
  function clearEntry() {
    const blank = emptyInventoryEntry();
    setFrom(blank.from);
    setTo(blank.to);
    setRoomId(blank.roomId);
    setAllotment(blank.allotment);
    setPrice(blank.price);
    setBlocked(blank.blocked);
  }
  useEffect(() => {
    clearEntry();
  }, [hotelId]);
  async function save(event: FormEvent) {
    event.preventDefault();
    await action.run(
      async () => {
        if (!roomId)
          throw new Error(
            t("اختر نوع الغرفة.", "Choose a room type.", "Oda tipi seçin."),
          );
        if (
          !validInventoryEntry(
            { from, to, roomId, allotment, price, blocked },
            admin,
          )
        )
          throw new Error(
            t(
              "أكمل التواريخ والقيم المطلوبة بشكل صحيح.",
              "Enter valid dates and all required values.",
            ),
          );
        if (admin) {
          const count = (Date.parse(to) - Date.parse(from)) / 86400000 + 1;
          if (!Number.isInteger(count) || count < 1 || count > 90)
            throw new Error(
              t(
                "اختر فترة من 1 إلى 90 يومًا.",
                "Choose an inclusive range of 1–90 days.",
                "1–90 günlük aralık seçin.",
              ),
            );
          await api(`/v1/admin/room-types/${roomId}/inventory`, {
            method: "PUT",
            token,
            body: {
              from,
              to,
              allotment: Number(allotment),
              priceHalalas: Math.round(Number(price) * 100),
            },
          });
        } else
          await api(`${base}/room-types/${roomId}/blocks/${from}`, {
            method: "PUT",
            token,
            body: { blocked: Number(blocked) },
          });
        setCalendarRange({ from, to: admin ? to : from });
        clearEntry();
        calendar.refresh();
      },
      t("تم حفظ التوفر.", "Inventory saved.", "Müsaitlik kaydedildi."),
    );
  }
  return (
    <div className="grid gap-6">
      <Alert>{action.error || calendar.error || rooms.error}</Alert>
      <Alert success>{action.notice}</Alert>
      <Panel
        title={
          admin
            ? t(
                "التوفر والأسعار اليومية",
                "Availability & nightly rates",
                "Müsaitlik ve gecelik fiyatlar",
              )
            : t(
                "الغرف المباعة خارج الموقع",
                "Offline room blocks",
                "Çevrimdışı oda blokları",
              )
        }
        subtitle={
          admin
            ? t(
                "الفترة تشمل يوم البداية والنهاية. التحديث يُحفظ كاملاً أو لا يُحفظ إذا تعارض مع الحجوزات.",
                "Both dates are included. Conflicting changes are rejected as a complete batch.",
                "Her iki tarih dahildir. Çakışan güncellemeler reddedilir.",
              )
            : t(
                "أدخل إجمالي الغرف المحجوبة، وليس عدد الغرف الإضافي. الأسعار غير متاحة للموظفين.",
                "Enter the total blocked rooms, not additional rooms. Staff cannot access rates.",
                "Ek oda değil, toplam bloklanan oda sayısını girin.",
              )
        }
        action={<CalendarDays className="text-olive" />}
      >
        <form onSubmit={save} className="grid gap-4">
          <fieldset disabled={action.busy} className="grid min-w-0 gap-4">
            <div className="grid gap-4 sm:grid-cols-2">
              <Field label={t("من تاريخ", "From", "Başlangıç")}>
                <input
                  className={field}
                  type="date"
                  required
                  value={from}
                  onChange={(e) => {
                    setFrom(e.target.value);
                    if (!admin) setTo(e.target.value);
                  }}
                />
              </Field>
              {admin && (
                <Field
                  label={t(
                    "حتى تاريخ (شامل)",
                    "Through date (inclusive)",
                    "Bitiş (dahil)",
                  )}
                >
                  <input
                    className={field}
                    type="date"
                    min={from}
                    max={localDay(365)}
                    required
                    value={to}
                    onChange={(e) => setTo(e.target.value)}
                  />
                </Field>
              )}
            </div>
            {hotelId ? (
              <div className="grid gap-4">
                <Field label={t("نوع الغرفة", "Room type", "Oda tipi")}>
                  <select
                    className={field}
                    required
                    value={roomId}
                    onChange={(e) => setRoomId(e.target.value)}
                  >
                    <option value="">
                      {t("اختر الغرفة", "Choose a room", "Oda seçin")}
                    </option>
                    {rooms.data?.roomTypes.map((r) => (
                      <option key={r.id} value={r.id}>
                        {name(r)}
                      </option>
                    ))}
                  </select>
                </Field>
                {admin ? (
                  <div className="grid gap-4 sm:grid-cols-2">
                    <Field
                      hint={t("إجمالي غرف هذا النوع المخصصة لرحلة الراحة في كل ليلة، ويشمل المحجوز والمحجوب. مثال: ١٠ غرف − ٣ حجوزات − غرفتين محجوبتين − حجز مؤقت واحد = ٤ متاحة. نفس العدد يطبق لكل يوم في الفترة.", "Total rooms of this type allocated to Raha each night, including booked and blocked rooms. Example: 10 − 3 booked − 2 blocked − 1 held = 4 available. The same total applies to each date in the range.")}
                      label={t(
                        "إجمالي الحصة اليومية",
                        "Total nightly allotment",
                        "Gecelik toplam kontenjan",
                      )}
                    >
                      <input
                        className={field}
                        required
                        type="number"
                        min={0}
                        max={10000}
                        value={allotment}
                        onChange={(e) => setAllotment(e.target.value)}
                      />
                    </Field>
                    <Field
                      label={t(
                        "السعر لكل غرفة / ليلة (ريال)",
                        "Rate per room / night (SAR)",
                        "Oda / gece fiyatı (SAR)",
                      )}
                    >
                      <input
                        className={field}
                        required
                        type="number"
                        min={0}
                        max={10000000}
                        step="0.01"
                        value={price}
                        onChange={(e) => setPrice(e.target.value)}
                      />
                    </Field>
                  </div>
                ) : (
                  <Field
                    label={t(
                      "إجمالي الغرف المحجوبة لهذا اليوم",
                      "Total blocked rooms for this date",
                      "Bu tarihte toplam bloklanan oda",
                    )}
                  >
                    <input
                      className={field}
                      required
                      type="number"
                      min={0}
                      max={10000}
                      value={blocked}
                      onChange={(e) => setBlocked(e.target.value)}
                    />
                  </Field>
                )}
                <Button
                  type="submit"
                  busy={action.busy}
                  disabled={
                    !validInventoryEntry(
                      { from, to, roomId, allotment, price, blocked },
                      admin,
                    )
                  }
                >
                  {admin
                    ? t(
                        "حفظ الأسعار والتوفر",
                        "Save rates & availability",
                        "Fiyat ve müsaitliği kaydet",
                      )
                    : t(
                        "حفظ إجمالي الحجب",
                        "Save total blocks",
                        "Toplam blokları kaydet",
                      )}
                </Button>
              </div>
            ) : (
              <Empty
                title={t(
                  "اختر فندقًا أولاً",
                  "Select a hotel first",
                  "Önce otel seçin",
                )}
              />
            )}
          </fieldset>
        </form>
      </Panel>
      <Panel
        title={t("تقويم الغرف", "Room calendar", "Oda takvimi")}
        action={<Refresh onClick={calendar.refresh} busy={calendar.loading} />}
      >
        <div className="mb-5 grid gap-4 sm:grid-cols-2">
          <Field label={t("عرض التقويم من", "Calendar from")}>
            <input
              type="date"
              className={field}
              value={calendarRange.from}
              onChange={(e) =>
                setCalendarRange((range) => ({
                  ...range,
                  from: e.target.value,
                }))
              }
            />
          </Field>
          <Field label={t("عرض التقويم حتى", "Calendar through")}>
            <input
              type="date"
              className={field}
              min={calendarRange.from}
              value={calendarRange.to}
              onChange={(e) =>
                setCalendarRange((range) => ({ ...range, to: e.target.value }))
              }
            />
          </Field>
        </div>
        {calendar.loading ? (
          <Loading />
        ) : !calendar.data?.days.length ? (
          <Empty
            title={t(
              "لا توجد بيانات لهذه الفترة",
              "No inventory for this range",
              "Bu aralıkta veri yok",
            )}
            body={t(
              "حدد الغرف والأسعار من نموذج التوفر.",
              "Set nightly allotments and rates using the form above.",
              "Yukarıdaki form ile kontenjan belirleyin.",
            )}
          />
        ) : (
          <div className="grid gap-3 sm:grid-cols-2 xl:grid-cols-3">
            {calendar.data.days.map((day) => (
              <article
                key={`${day.roomTypeId}:${day.date}`}
                className="rounded-2xl border border-coffee/10 p-4"
              >
                <p className="text-xs text-coffee/60" dir="ltr">
                  {day.date}
                </p>
                <h3 className="mt-2 font-extrabold leading-7">
                  {day.roomTypeName}
                </h3>
                <div className="my-4 flex items-end gap-2">
                  <strong
                    className={`text-3xl ${day.available ? "text-teal" : "text-amber-800"}`}
                  >
                    {day.available}
                  </strong>
                  <span className="pb-1 text-xs text-coffee/60">
                    {t("متاح", "available", "müsait")}
                  </span>
                </div>
                <dl className="grid grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  <dt>{t("الحصة", "Allotment", "Kontenjan")}</dt>
                  <dd>{day.allotment}</dd>
                  <dt>{t("المحجوب", "Blocked", "Bloklanan")}</dt>
                  <dd>{day.blocked}</dd>
                  <dt>{t("محجوز", "Booked", "Rezerve")}</dt>
                  <dd>{day.booked}</dd>
                  <dt>{t("حجز مؤقت", "Held", "Geçici")}</dt>
                  <dd>{day.held}</dd>
                  {admin && (
                    <>
                      <dt>{t("سعر الليلة", "Nightly rate", "Gecelik")}</dt>
                      <dd>{sar(day.priceHalalas || 0, language)}</dd>
                    </>
                  )}
                </dl>
                <Button
                  variant="secondary"
                  className="mt-4 w-full"
                  onClick={() => {
                    setRoomId(day.roomTypeId);
                    setFrom(day.date);
                    setTo(day.date);
                    setAllotment(String(day.allotment));
                    setPrice(String((day.priceHalalas || 0) / 100));
                    setBlocked(String(day.blocked));
                    window.scrollTo({ top: 0, behavior: "smooth" });
                  }}
                >
                  {t("تعديل هذا اليوم", "Edit this day", "Bu günü düzenle")}
                </Button>
              </article>
            ))}
          </div>
        )}
      </Panel>
    </div>
  );
}
