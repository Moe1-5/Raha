import { useState } from "react";
import { api, type Pagination } from "../api";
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
type Log = {
  id: string;
  action?: string;
  targetType?: string;
  actorEmail?: string;
  createdAt: string;
  kind?: string;
  recipient?: string;
  state?: string;
  attempts?: number;
  lastErrorCode?: string;
  targetId?: string;
  details?: Record<string, unknown>;
  availableAt?: string | null;
  expiresAt?: string | null;
  sentAt?: string | null;
  canRetry?: boolean;
  bookingId?: string | null;
  supportThreadId?: string | null;
  guestName?: string | null;
  checkIn?: string | null;
  checkOut?: string | null;
  hotelNameAr?: string | null;
  hotelNameEn?: string | null;
};
const descriptions: Record<string, [string, string, string?]> = {
  'city.create':['إضافة مدينة جديدة','City added'],
  'hotel.image_upload':['رفع صورة للفندق','Hotel image uploaded'],
  'refund.drafted': ['حجز مبلغ لمسودة استرداد', 'Refund amount reserved in draft'],
  'payout.drafted': ['حجز حصص الفندق لمسودة دفعة', 'Hotel shares reserved in payout draft'],
  'payout.execute': ['تشغيل محاكاة دفعة فندق محلية', 'Local hotel payout simulation'],
  'payout.void': ['إلغاء مسودة دفعة وتحرير الحصص', 'Payout draft voided and shares released'],
  'payout.reconcile': ['مراجعة نتيجة دفعة تجريبية غير مؤكدة', 'Uncertain payout simulation reconciled'],
  'refund.execute': ['تشغيل محاكاة استرداد محلية فقط', 'Local refund simulation only'],
  'refund.void': ['إلغاء مسودة استرداد وتحرير مبلغها', 'Refund draft voided and reservation released'],
  'refund.reconcile': ['مراجعة نتيجة محاكاة غير مؤكدة', 'Uncertain simulation reconciled'],
  booking_confirmation: ["تأكيد الحجز", "Booking confirmation"],
  hotel_booking_confirmation: ["تأكيد الحجز للفندق", "Hotel booking confirmation", "Otel rezervasyon onayı"],
  hotel_check_in: ['رابط تسجيل الوصول للفندق', 'Hotel check-in link', 'Otel giriş bağlantısı'],
  admin_booking_confirmed: ['إشعار الإدارة بتأكيد الحجز', 'Admin booking confirmation', 'Yönetici rezervasyon onayı'],
  admin_guest_checked_in: ['إشعار الإدارة بوصول الضيف', 'Admin guest check-in', 'Yönetici misafir giriş bildirimi'],
  'admin.booking_email_preferences': ['تعديل رسائل الإدارة', 'Admin email preferences updated', 'Yönetici e-posta tercihleri güncellendi'],
  hotel_arrival_reminder: ["تذكير الفندق قبل الوصول بيوم", "Hotel reminder the day before arrival", "Otele varıştan bir gün önce hatırlatma"],
  hotel_booking_cancelled: ["إشعار الفندق بإلغاء الحجز", "Hotel booking cancellation", "Otel rezervasyon iptali"],
  account_security: ['رمز استعادة كلمة المرور أو تحديث أمان الحساب', 'Password recovery code or account security update'],
  'customer.profile': ['تعديل بيانات حساب العميل', 'Customer profile updated'],
  'customer.password_reset': ['استعادة كلمة مرور العميل', 'Customer password recovered'],
  'customer.password_change': ['تغيير كلمة مرور العميل', 'Customer password changed'],
  'hotel.content': ['تعديل صور الفندق والوصف والخدمات', 'Hotel images, descriptions and amenities updated'],
  booking_cancellation: ['تحديث طلب الإلغاء (ليس استردادًا)', 'Cancellation update (not a refund)'],
  'cancellation.requested': ['تقديم طلب إلغاء', 'Cancellation requested'],
  'cancellation.withdrawn': ['سحب طلب الإلغاء', 'Cancellation withdrawn'],
  'cancellation.approved': ['إلغاء الحجز وتحرير الغرف', 'Booking cancelled and inventory released'],
  'cancellation.declined': ['رفض طلب الإلغاء', 'Cancellation declined'],
  support_reply: ["إشعار برد فريق الدعم", "Support reply notification"],
  customer_access: ["رمز التحقق من بريد العميل", "Customer email verification"],
  booking_recovery: ["رمز استعادة الوصول إلى الحجز", "Booking access recovery"],
  credential_change: ["إشعار بتغيير بيانات الدخول", "Credentials changed"],
  "inventory.set": ["تحديث عدد الغرف أو أسعارها", "Room allotment/rate updated"],
  "inventory.block": ["تحديث حجب الغرف", "Room blocks updated"],
  "staff.create": ["إنشاء حساب موظف", "Staff account created"],
  "staff.profile": ["تعديل بيانات الموظف", "Staff contact details updated"],
  "staff.active": ["تغيير حالة حساب الموظف", "Staff account status changed"],
  "staff.assign_hotels": ["تعديل تكليفات الموظف", "Staff hotel assignments updated"],
  "customer.active": ["تغيير حالة حساب العميل", "Customer account status changed"],
  "customer.claim_booking": ["ربط حجز بحساب العميل", "Booking linked to customer"],
  "hotel.create": ["إضافة فندق", "Hotel created"],
  "hotel.update": ["تحديث بيانات الفندق", "Hotel updated"],
  "room_type.create": ["إضافة نوع غرفة", "Room type created"],
  "room_type.update": ["تحديث نوع غرفة", "Room type updated"],
  "settlement.update": ["تحديث سجل تسوية الفندق", "Hotel settlement updated"],
  "notification.retry": ["إعادة جدولة إشعار", "Notification requeued"],
  "support.reply": ["إرسال رد دعم", "Support reply sent"],
  "support.close": ["إغلاق محادثة الدعم", "Support conversation closed"],
  "account.password_changed": ["تغيير كلمة المرور", "Password changed"],
  "staff.credentials_reset": ["إعادة ضبط بيانات دخول الموظف", "Staff credentials reset"],
  "admin.operator_recovery": ["استعادة حساب المدير بواسطة المشغّل", "Operator admin recovery"],
  "customer.sign_in": ["دخول العميل", "Customer signed in"],
  "booking.access_recovered": ["استعادة الوصول إلى الحجز", "Booking access recovered"],
  "booking.mock_confirm": ["تأكيد حجز تجريبي", "Mock booking confirmed"],
  "booking.demo_confirmed": ["تأكيد حجز تجريبي", "Demo booking confirmed"],
  "booking.payment_confirmed": ["تأكيد دفع الحجز", "Booking payment confirmed"],
  "booking.check-in": ["تسجيل وصول الضيف", "Guest checked in"],
  "booking.check-out": ["تسجيل مغادرة الضيف", "Guest checked out"],
  "booking.no-show": ["تسجيل عدم الحضور", "Guest marked no-show"],
  "payment.exception": ["دفع يحتاج إلى مراجعة", "Payment needs review"],
  "payment_exception.resolve": ["تسجيل معالجة استثناء دفع", "Payment exception marked resolved"],
};
const detailLabels: Record<string, [string, string]> = {
  from: ["من تاريخ", "From"], to: ["حتى تاريخ", "Through"], date: ["التاريخ", "Date"], stayDate: ["تاريخ الإقامة", "Stay date"], allotment: ["إجمالي الغرف", "Allotment"], priceHalalas: ["السعر بالهللات", "Rate in halalas"], blocked: ["الغرف المحجوبة", "Blocked rooms"], isActive: ["نشط", "Active"], hotelIds: ["الفنادق المكلّف بها", "Assigned hotel IDs"], status: ["الحالة", "Status"], hotelShareHalalas: ["حصة الفندق بالهللات", "Hotel share in halalas"], note: ["الملاحظة", "Note"], profileUpdated: ["تحديث بيانات الاتصال", "Contact details updated"], maxGuests: ["السعة", "Guest capacity"], nameAr: ["الاسم بالعربية", "Arabic name"], nameEn: ["الاسم بالإنجليزية", "English name"], nameTr: ["الاسم بالتركية", "Turkish name"], slug: ["معرّف الرابط", "URL slug"], city: ["المدينة", "City"], hotelId: ["الفندق", "Hotel ID"], roomTypeId: ["نوع الغرفة", "Room type ID"], bookingId: ["مرجع الحجز", "Booking reference"],
};
export function Logs({
  token,
  kind,
}: OperationsProps & { kind: "audit" | "notifications" }) {
  const { t, language } = useLocale(),
    action = useAction(),
    [offset, setOffset] = useState(0),
    [state, setState] = useState(""),
    collection = kind === "audit" ? "events" : "notifications";
  const list = useResource<Record<string, Log[]> & { pagination: Pagination }>(
    `/v1/admin/${kind}?limit=20&offset=${offset}${state ? `&state=${state}` : ""}`,
    token,
  );
  return (
    <Panel
      title={
        kind === "audit"
          ? t("سجل العمليات", "Audit trail", "İşlem geçmişi")
          : t("حالة الإشعارات", "Notification delivery", "Bildirim teslimatı")
      }
      subtitle={kind === "audit" ? t("يوضح من نفذ التغيير ومتى وعلى أي سجل. افتح التفاصيل لمراجعة القيم المسجلة؛ هذا السجل للقراءة وليس للتراجع عن التغييرات.", "See who changed what, when, and on which record. Expand an event for recorded values. This is a read-only history, not an undo tool.") : t("متابعة رسائل البريد الآلية: تأكيد الحجز، ردود الدعم، والتحقق. حالة الإرسال تعني قبول خدمة البريد للرسالة، ولا تؤكد وصولها إلى صندوق العميل أو قراءتها.", "Tracks automated email: booking confirmations, support notices and verification. Sent means the mail service accepted the message, not proof it reached the inbox or was read.")}
      action={<Refresh onClick={list.refresh} busy={list.loading} />}
    >
      <Alert>{action.error || list.error}</Alert>
      <Alert success>{action.notice}</Alert>
      {kind === "notifications" && (
        <Field label={t("حالة الإرسال", "Delivery status", "Teslimat durumu")}>
          <select
            className={field + " mb-5"}
            value={state}
            onChange={(e) => {
              setState(e.target.value);
              setOffset(0);
            }}
          >
            <option value="">{t("الكل", "All", "Tümü")}</option>
            {["pending", "sending", "sent", "failed"].map((s) => (
              <option key={s} value={s}>
                {({ pending: t("قيد الانتظار", "Pending"), sending: t("جارٍ الإرسال", "Sending"), sent: t("تم الإرسال", "Sent"), failed: t("فشل الإرسال", "Failed") } as Record<string,string>)[s]}
              </option>
            ))}
          </select>
        </Field>
      )}
      {list.loading ? (
        <Loading />
      ) : !list.data?.[collection].length ? (
        <Empty
          title={t(
            "لا توجد سجلات لهذه القائمة",
            "No records in this view",
            "Bu görünümde kayıt yok",
          )}
        />
      ) : (
        <div className="grid gap-3">
          {list.data[collection].map((item) => (
            <article
              key={item.id}
              className="rounded-2xl border border-coffee/10 p-4"
            >
              <div className="flex flex-wrap justify-between gap-2">
                <strong className="break-all text-sm">
                  {descriptions[item.action || item.kind || ""] ? t(...descriptions[item.action || item.kind || ""]) : t("حدث تشغيلي", "Operational event")}
                </strong>
                {item.state && <Status value={item.state} />}
              </div>
              <p className="mt-2 break-all text-xs text-coffee/60" dir="ltr">
                {item.actorEmail || item.recipient || t("إجراء آلي أو إجراء عميل", "System or customer action")} ·{" "}
                {new Date(item.createdAt).toLocaleString(language, { timeZone: "Asia/Riyadh" })}
              </p>
              <details className="mt-4 text-sm">
                <summary className="cursor-pointer font-bold text-teal">{t("تفاصيل السجل", "Record details")}</summary>
                <dl className="portal-details mt-4">
                  <dt>{t("رقم السجل", "Record ID")}</dt><dd className="break-all" dir="ltr">{item.id}</dd>
                  <dt>{t("نوع الحدث", "Event type")}</dt><dd dir="ltr">{item.action || item.kind}</dd>
                  {kind === "audit" ? <>
                    <dt>{t("نوع السجل المتأثر", "Affected record type")}</dt><dd>{item.targetType}</dd>
                    <dt>{t("معرّف السجل المتأثر", "Affected record ID")}</dt><dd className="break-all" dir="ltr">{item.targetId}</dd>
                    {Object.entries(item.details || {}).filter(([key]) => detailLabels[key]).map(([key,value]) => <div key={key} className="contents"><dt>{t(...detailLabels[key])}</dt><dd className="break-words">{typeof value === "boolean" ? (value ? t("نعم", "Yes") : t("لا", "No")) : Array.isArray(value) ? value.join(", ") : String(value ?? "—")}</dd></div>)}
                  </> : <>
                    <dt>{t("المستلم", "Recipient")}</dt><dd className="break-all" dir="ltr">{item.recipient}</dd>
                    {item.bookingId && <>
                      <dt>{t("مرجع الحجز", "Booking reference")}</dt><dd className="break-all" dir="ltr">{item.bookingId}</dd>
                      <dt>{t("الضيف", "Guest")}</dt><dd>{item.guestName}</dd>
                      <dt>{t("الفندق", "Hotel")}</dt><dd>{language === "ar" ? item.hotelNameAr : item.hotelNameEn}</dd>
                      <dt>{t("الإقامة", "Stay")}</dt><dd dir="ltr">{item.checkIn} → {item.checkOut}</dd>
                    </>}
                    {item.supportThreadId && <><dt>{t("مرجع محادثة الدعم", "Support conversation reference")}</dt><dd className="break-all" dir="ltr">{item.supportThreadId}</dd></>}
                    <dt>{t("محاولات الإرسال", "Delivery attempts")}</dt><dd>{item.attempts ?? 0}</dd>
                    {[["availableAt",t("موعد المحاولة", "Scheduled attempt")],["sentAt",t("وقت قبول خدمة البريد", "Accepted by mail service")],["expiresAt",t("انتهاء الصلاحية", "Expires")]].map(([key,label]) => <div className="contents" key={key}><dt>{label}</dt><dd>{item[key as keyof Log] ? new Date(String(item[key as keyof Log])).toLocaleString(language,{timeZone:"Asia/Riyadh"}) : t("غير محدد", "Not set")}</dd></div>)}
                    <dt>{t("آخر خطأ في الإرسال", "Last delivery error")}</dt><dd>{({ SUPPRESSED: t("تم منع الإرسال لأن الإشعار لم يعد مؤهلًا وفق الإعدادات الحالية أو حالة الحجز. لم تُرسل رسالة.", "Delivery was suppressed because the notification is no longer eligible under the current settings or booking state. No email was sent.", "Bildirim, mevcut ayarlar veya rezervasyon durumu nedeniyle artık uygun olmadığından gönderilmedi. E-posta gönderilmedi."), EXPIRED: t("انتهت صلاحية الرسالة", "Message expired"), RETRY_LIMIT: t("استُنفدت محاولات الإرسال", "Delivery attempts exhausted"), DELIVERY_FAILED: t("تعذر الإرسال عبر خدمة البريد", "Mail service delivery failed"), ACCOUNT_DISABLED: t("تم تعطيل حساب المستلم", "Recipient account disabled") } as Record<string,string>)[item.lastErrorCode || ""] || (item.lastErrorCode ? t("تعذر الإرسال", "Delivery error") : t("لا يوجد", "None"))}</dd>
                  </>}
                </dl>
                {kind === "notifications" && <p className="mt-4 text-xs leading-7 text-coffee/60">{t("هذا إشعار بريد صادر، وليس رسالة واردة للإدارة. محتوى البريد ورموز التحقق لا تظهر هنا. راجع الحجز في الحجوزات، أو المحادثة في خدمة العملاء. إعادة المحاولة متاحة للرسائل الفاشلة ذات المحتوى المتاح والصلاحية السارية فقط.", "This is outgoing email, not an admin inbox message. Email bodies and verification codes are hidden here. Review the booking under Reservations or the conversation under Customer support. Only failed, unexpired messages with retained content can be retried.")}</p>}
              </details>
              {item.canRetry && (
                <Button
                  variant="secondary"
                  busy={action.busy}
                  className="mt-4"
                  onClick={() =>
                    void action.run(
                      async () => {
                        await api(`/v1/admin/notifications/${item.id}/retry`, {
                          method: "POST",
                          token,
                        });
                        list.refresh();
                      },
                      t(
                        "أُضيف الإشعار إلى قائمة الإرسال.",
                        "Notification queued for delivery.",
                        "Bildirim sıraya alındı.",
                      ),
                    )
                  }
                >
                  {t(
                    "إعادة جدولة الإرسال",
                    "Retry eligible delivery",
                    "Teslimatı yeniden dene",
                  )}
                </Button>
              )}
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
  );
}
