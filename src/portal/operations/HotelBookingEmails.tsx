import { useEffect, useRef, useState, type FormEvent } from "react";
import { api } from "../api";
import { useLocale } from "../shared/Locale";
import { Alert, Button, Empty, Field, Loading, Panel, field } from "../shared/ui";
import type { OperationsProps } from "./types";

export type BookingEmailSettings = {
  enabled: boolean;
  reminderEnabled: boolean;
  reminderHour: number;
  checkInLinksEnabled: boolean;
  recipients: { name: string; email: string; language: "ar" | "en" | "tr" }[];
};

export const defaultBookingEmails = (): BookingEmailSettings => ({
  enabled: false, reminderEnabled: true, reminderHour: 9, checkInLinksEnabled: false, recipients: [],
});

export function bookingEmailError(value: BookingEmailSettings) {
  if (value.recipients.length > 10) return "limit";
  if (value.enabled && value.recipients.length === 0) return "required";
  if (!Number.isInteger(value.reminderHour) || value.reminderHour < 0 || value.reminderHour > 23) return "hour";
  const emails = new Set<string>();
  for (const recipient of value.recipients) {
    const name = recipient.name.trim(), email = recipient.email.trim();
    if (name.length < 2 || name.length > 150) return "name";
    if (email.length > 254 || !/^[^\s@]+@[^\s@]+\.[^\s@]+$/.test(email)) return "email";
    if (!["ar", "en", "tr"].includes(recipient.language)) return "language";
    if (emails.has(email.toLowerCase())) return "duplicate";
    emails.add(email.toLowerCase());
  }
  return null;
}

// Keep the standalone form password-free; other admin Update controls require credentials.
export function BookingEmailForm({ value, dirty, busy, onChange, onSave, onDiscard }: {
  value: BookingEmailSettings;
  dirty: boolean;
  busy: boolean;
  onChange: (value: BookingEmailSettings) => void;
  onSave: (event: FormEvent<HTMLFormElement>) => void;
  onDiscard: () => void;
}) {
  const { t } = useLocale();
  function updateRecipient(index: number, updated: Partial<BookingEmailSettings["recipients"][number]>) {
    onChange({ ...value, recipients: value.recipients.map((recipient, i) => i === index ? { ...recipient, ...updated } : recipient) });
  }
  return <form onSubmit={onSave} className="grid gap-5">
    <div className="rounded-2xl border border-teal/20 bg-paper p-4" data-booking-email-controls>
      <div className="flex flex-wrap gap-3">
        <Button type="submit" busy={busy} disabled={!dirty}>{t("تحديث", "Update", "Güncelle")}</Button>
        <Button type="button" variant="secondary" disabled={busy || !dirty} onClick={onDiscard}>{t("إلغاء التغييرات", "Discard changes", "Değişiklikleri iptal et")}</Button>
      </div>
      <p className="mt-3 text-sm text-coffee/70">{t(
        "التغييرات مسودة حتى تضغط تحديث. احفظها أو ألغها قبل اختيار فندق آخر. لا تحتاج إلى كلمة مرور.",
        "Changes stay in draft until you select Update. Save or discard before choosing another hotel. No password is needed.",
        "Güncelle seçilene kadar değişiklikler taslaktır. Başka bir otel seçmeden önce kaydedin veya iptal edin. Parola gerekmez.",
      )}</p>
    </div>
    <fieldset disabled={busy} className="grid gap-5">
      <label className="flex items-start gap-3 text-sm font-bold">
        <input type="checkbox" className="mt-1 h-5 w-5 accent-teal" checked={value.enabled} onChange={e => onChange({ ...value, enabled: e.target.checked })} />
        {t("تفعيل رسائل تأكيد الحجز للفندق", "Enable hotel booking confirmation emails", "Otel rezervasyon onayı e-postalarını etkinleştir")}
      </label>
      <label className="flex items-start gap-3 text-sm font-bold">
        <input type="checkbox" className="mt-1 h-5 w-5 accent-teal" checked={value.reminderEnabled} onChange={e => onChange({ ...value, reminderEnabled: e.target.checked })} />
        {t("إرسال تذكير للفندق قبل الوصول بيوم", "Send the hotel a reminder the day before arrival", "Otele varıştan bir gün önce hatırlatma gönder")}
      </label>
      <Field label={t("ساعة التذكير بتوقيت السعودية (Asia/Riyadh)", "Reminder hour in Saudi time (Asia/Riyadh)", "Suudi Arabistan saatine göre hatırlatma saati (Asia/Riyadh)")}>
        <select className={field} dir="ltr" value={value.reminderHour} disabled={!value.reminderEnabled} onChange={e => onChange({ ...value, reminderHour: Number(e.target.value) })}>
          {Array.from({ length: 24 }, (_, hour) => <option key={hour} value={hour}>{String(hour).padStart(2, "0")}:00</option>)}
        </select>
      </Field>
      <label className="flex items-start gap-3 text-sm font-bold">
        <input type="checkbox" className="mt-1 h-5 w-5 accent-teal" checked={value.checkInLinksEnabled} onChange={e => onChange({ ...value, checkInLinksEnabled: e.target.checked })} />
        {t("إرسال رابط تسجيل الوصول يوم الوصول (09:00 بتوقيت السعودية، أو فور تأكيد الحجز إذا تجاوز الوقت)", "Send a check-in link on arrival day (09:00 Saudi time, or immediately for later confirmations)", "Varış günü giriş bağlantısı gönder (Suudi Arabistan saatiyle 09:00; daha geç onaylarda hemen)")}
      </label>
      <p className="text-sm leading-7 text-coffee/70">{t(
        "يصل تأكيد الحجز للعميل فور تأكيد الحجز. عند تفعيل رسائل الفندق، يصل التأكيد فورًا إلى جهات الاتصال المحفوظة ويُرسل تذكير قبل الوصول بيوم في الساعة المحددة إذا كان التذكير مفعّلًا. حجوزات الوصول في اليوم نفسه تتلقى التأكيد الفوري فقط. من دون جهات اتصال محفوظة، لا يُرسل بريد إلى هذه القائمة.",
        "The customer receives confirmation immediately when the booking is confirmed. When hotel emails are enabled, saved contacts receive immediate confirmation and, if reminders are enabled, a reminder the day before arrival at the selected hour. Same-day arrivals receive immediate confirmation only. With no saved contacts, no email is sent to this list.",
        "Rezervasyon onaylandığında müşteriye hemen onay gönderilir. Otel e-postaları etkinse kayıtlı kişilere hemen onay gönderilir; hatırlatmalar da etkinse varıştan bir gün önce seçilen saatte hatırlatma gönderilir. Aynı gün varışlarda yalnızca anlık onay gönderilir. Kayıtlı kişi yoksa bu listeye e-posta gönderilmez.",
      )}</p>
      <p className="text-sm leading-7 text-coffee/70">{t(
        "الإعدادات والتوقيت تخص الحجوزات الجديدة فقط. إضافة جهة اتصال لا ترسل رسائل لحجوزات سابقة. إيقاف الرسائل أو إزالة جهة اتصال يمنع رسائلها المنتظرة. تتلقى جهات اتصال الفندق إشعارًا عند الموافقة على إلغاء الحجز. البريد لا يغيّر حالة الإقامة؛ سجّل الوصول والمغادرة من صفحة الحجوزات.",
        "Settings and timing apply to new bookings only. Adding a contact does not send emails for earlier bookings. Turning emails off or removing a contact suppresses their queued emails. Hotel contacts receive a notice when a booking cancellation is approved. Emails do not update stay status; record check-in and check-out under Reservations.",
        "Ayarlar ve zamanlama yalnızca yeni rezervasyonlar için geçerlidir. Kişi eklemek önceki rezervasyonlar için e-posta göndermez. E-postaları kapatmak veya bir kişiyi kaldırmak ilgili sıradaki e-postaları engeller. Rezervasyon iptali onaylandığında otel kişilerine bildirim gönderilir. E-postalar konaklama durumunu değiştirmez; giriş ve çıkışı Rezervasyonlar sayfasından kaydedin.",
      )}</p>
      <div className="grid gap-4">
        <p className="text-sm leading-7 text-coffee/70">{t(
          "هذه القائمة مخصصة لفريق الفندق. اضبط رسائل الإدارة المستقلة من صفحة الإشعارات. رابط تسجيل الوصول خاص بالمستلم ولا يتطلب حساب موظف؛ ينتهي بنهاية يوم الوصول، ولا يسجّل الوصول إلا بعد الضغط على زر التأكيد داخل الصفحة.",
          "This list is for the hotel team. Configure separate admin emails under Notifications. A private check-in link needs no staff account, expires at the end of arrival day and only records arrival after confirmation on the page.",
          "Bu liste otel ekibi içindir. Ayrı yönetici e-postalarını Bildirimler bölümünden ayarlayın. Özel giriş bağlantısı personel hesabı gerektirmez, varış günü sonunda sona erer ve yalnızca sayfada onay verildiğinde giriş kaydeder.",
        )}</p>
        <h3 className="font-bold">{t("جهات اتصال البريد فقط", "Email-only contacts", "Yalnızca e-posta kişileri")} ({value.recipients.length}/10)</h3>
        {value.recipients.map((recipient, index) => <fieldset key={index} className="grid min-w-0 gap-4 rounded-2xl border border-coffee/10 p-4">
          <legend className="px-2 text-sm font-bold">{t("جهة الاتصال", "Contact", "Kişi")} {index + 1}</legend>
          <div className="grid gap-4 lg:grid-cols-3">
            <Field label={t("اسم المستلم", "Recipient name", "Alıcı adı")}><input className={field} required minLength={2} maxLength={150} value={recipient.name} onChange={e => updateRecipient(index, { name: e.target.value })} /></Field>
            <Field label={t("البريد الإلكتروني", "Email", "E-posta")}><input className={field} type="email" dir="ltr" required maxLength={254} autoComplete="off" value={recipient.email} onChange={e => updateRecipient(index, { email: e.target.value })} /></Field>
            <Field label={t("لغة الرسائل", "Email language", "E-posta dili")}><select className={field} value={recipient.language} onChange={e => updateRecipient(index, { language: e.target.value as "ar" | "en" | "tr" })}>
              <option value="ar">{t("العربية", "Arabic", "Arapça")}</option>
              <option value="en">{t("الإنجليزية", "English", "İngilizce")}</option>
              <option value="tr">{t("التركية", "Turkish", "Türkçe")}</option>
            </select></Field>
          </div>
          <Button type="button" variant="secondary" onClick={() => onChange({ ...value, recipients: value.recipients.filter((_, i) => i !== index) })}>{t("إزالة جهة الاتصال", "Remove contact", "Kişiyi kaldır")} {index + 1}</Button>
        </fieldset>)}
        <Button type="button" variant="secondary" disabled={value.recipients.length >= 10} onClick={() => onChange({ ...value, recipients: [...value.recipients, { name: "", email: "", language: "ar" }] })}>{t("إضافة جهة اتصال (حتى 10 لكل فندق)", "Add contact (up to 10 per hotel)", "Kişi ekle (otel başına en fazla 10)")}</Button>
      </div>
    </fieldset>
  </form>;
}

function HotelEmailEditor({ hotelId, token, onDirty }: { hotelId: string; token: string; onDirty: (dirty: boolean) => void }) {
  const { t } = useLocale();
  const [saved, setSaved] = useState<BookingEmailSettings | null>(null);
  const [draft, setDraft] = useState<BookingEmailSettings | null>(null);
  const [loading, setLoading] = useState(true), [busy, setBusy] = useState(false);
  const [error, setError] = useState(""), [notice, setNotice] = useState("");
  const [revision, setRevision] = useState(0);
  const mounted = useRef(false), saving = useRef(false);
  const dirty = !!draft && JSON.stringify(saved) !== JSON.stringify(draft);
  useEffect(() => { onDirty(dirty); }, [dirty, onDirty]);
  useEffect(() => {
    mounted.current = true;
    return () => { mounted.current = false; };
  }, []);
  useEffect(() => {
    const controller = new AbortController();
    setLoading(true); setError("");
    api<BookingEmailSettings>(`/v1/admin/hotels/${encodeURIComponent(hotelId)}/booking-emails`, { token, signal: controller.signal })
      .then(value => {
        if (controller.signal.aborted) return;
        const settings = { ...defaultBookingEmails(), ...value };
        setSaved(settings); setDraft(settings);
      })
      .catch((reason: Error) => { if (!controller.signal.aborted) setError(reason.message); })
      .finally(() => { if (!controller.signal.aborted) setLoading(false); });
    return () => controller.abort();
  }, [hotelId, token, revision]);
  useEffect(() => {
    if (!dirty) return;
    const warn = (event: BeforeUnloadEvent) => { event.preventDefault(); event.returnValue = ""; };
    window.addEventListener("beforeunload", warn);
    return () => window.removeEventListener("beforeunload", warn);
  }, [dirty]);

  async function save(event: FormEvent<HTMLFormElement>) {
    event.preventDefault();
    if (!draft || !dirty || saving.current) return;
    setError(""); setNotice("");
    const errors = {
      limit: t("الحد الأقصى 10 جهات اتصال لكل فندق.", "Use at most 10 contacts per hotel.", "Otel başına en fazla 10 kişi ekleyin."),
      required: t("أضف جهة اتصال واحدة على الأقل لتفعيل رسائل الفندق.", "Add at least one contact to enable hotel emails.", "Otel e-postalarını etkinleştirmek için en az bir kişi ekleyin."),
      hour: t("اختر ساعة من 0 إلى 23.", "Choose an hour from 0 to 23.", "0 ile 23 arasında bir saat seçin."),
      name: t("يجب أن يكون الاسم من 2 إلى 150 حرفًا بعد حذف الفراغات الطرفية.", "Names must be 2–150 characters after trimming spaces.", "Adlar, baştaki ve sondaki boşluklar çıkarıldıktan sonra 2–150 karakter olmalıdır."),
      email: t("أدخل بريدًا صالحًا لا يزيد على 254 حرفًا.", "Enter a valid email of at most 254 characters.", "En fazla 254 karakterlik geçerli bir e-posta girin."),
      language: t("اختر العربية أو الإنجليزية أو التركية.", "Choose Arabic, English or Turkish.", "Arapça, İngilizce veya Türkçe seçin."),
      duplicate: t("البريد الإلكتروني مكرر؛ اختلاف حالة الأحرف لا يجعله مختلفًا.", "Each email must be unique, regardless of letter case.", "Her e-posta, büyük/küçük harf farkı gözetilmeksizin benzersiz olmalıdır."),
    };
    const invalid = bookingEmailError(draft);
    if (invalid) { setError(errors[invalid]); return; }
    saving.current = true; setBusy(true);
    try {
      const value = await api<BookingEmailSettings>(`/v1/admin/hotels/${encodeURIComponent(hotelId)}/booking-emails`, {
        method: "PUT", token,
        body: { ...draft, recipients: draft.recipients.map(recipient => ({ ...recipient, name: recipient.name.trim(), email: recipient.email.trim() })) },
      });
      if (!mounted.current) return;
      setSaved(value); setDraft(value);
      setNotice(t("تم حفظ إعدادات بريد الفندق.", "Hotel email settings saved.", "Otel e-posta ayarları kaydedildi."));
    } catch (reason) {
      if (mounted.current) setError((reason as Error).message);
    } finally {
      saving.current = false;
      if (mounted.current) setBusy(false);
    }
  }
  return <>
    <Alert>{error}</Alert><Alert success>{notice}</Alert>
    {loading ? <Loading /> : !draft ? <Button variant="secondary" onClick={() => setRevision(value => value + 1)}>{t("إعادة المحاولة", "Retry", "Yeniden dene")}</Button> :
      <BookingEmailForm value={draft} dirty={dirty} busy={busy} onSave={save} onChange={value => { setDraft(value); setError(""); setNotice(""); }} onDiscard={() => { setDraft(saved); setError(""); setNotice(""); }} />}
  </>;
}

export function HotelBookingEmails(props: OperationsProps) {
  const { t, name } = useLocale();
  const [selected, setSelected] = useState(() => props.hotels.find(hotel => hotel.id === props.hotelId)?.id || props.hotels[0]?.id || "");
  const [dirty, setDirty] = useState(false);
  const hotelId = props.hotels.some(hotel => hotel.id === selected) ? selected : props.hotels.find(hotel => hotel.id === props.hotelId)?.id || props.hotels[0]?.id || "";
  if (props.role !== "admin") return null;
  return <Panel title={t("بريد حجوزات الفندق", "Hotel booking emails", "Otel rezervasyon e-postaları")} subtitle={t(
    "للمدير فقط: جهات اتصال مستقلة عن حسابات الموظفين، لا تنشئ حسابات دخول. حسابات دخول الموظفين اختيارية ومنفصلة وتظل الحالية تعمل كالمعتاد؛ لا تُضاف تلقائيًا إلى هذه القائمة.",
    "Admin only: these contacts are separate from staff accounts and do not create logins. Staff logins are optional and separate; existing accounts keep working as usual and are not added to this list automatically.",
    "Yalnızca yönetici: Bu kişiler personel hesaplarından ayrıdır ve giriş hesabı oluşturmaz. Personel girişleri isteğe bağlı ve ayrıdır; mevcut hesaplar normal çalışmaya devam eder ve bu listeye otomatik eklenmez.",
  )}>
    {!hotelId ? <Empty title={t("أضف فندقًا أولًا لإعداد جهات الاتصال.", "Add a hotel first to configure contacts.", "Kişileri yapılandırmak için önce bir otel ekleyin.")} /> : <>
      <div className="mb-5"><Field label={t("الفندق", "Hotel", "Otel")} hint={dirty ? t("احفظ التغييرات أو ألغها لتغيير الفندق.", "Save or discard changes to switch hotels.", "Otel değiştirmek için değişiklikleri kaydedin veya iptal edin.") : undefined}>
        <select className={field} value={hotelId} disabled={dirty} onChange={event => { setDirty(false); setSelected(event.target.value); }}>
          {props.hotels.map(hotel => <option key={hotel.id} value={hotel.id}>{name(hotel)}</option>)}
        </select>
      </Field></div>
      <HotelEmailEditor key={`${props.token}:${hotelId}`} hotelId={hotelId} token={props.token} onDirty={setDirty} />
    </>}
  </Panel>;
}
