import { useState, type FormEvent } from "react";
import { Plus, ShieldCheck } from "lucide-react";
import { Confirmation, PasswordInput } from "../shared/inputs";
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
import { HotelBookingEmails } from "./HotelBookingEmails";
type Person = {
  id: string;
  email: string;
  isActive: boolean;
  hotelIds?: string[];
  createdAt: string;
  fullName?: string | null;
  phone?: string | null;
  contactSource?: 'profile' | 'booking';
  bookingCount?: number;
  lastCheckIn?: string | null;
};
function ContactEditor({ person, token, refresh }: { person: Person; token: string; refresh: () => void }) {
  const { t } = useLocale(), action = useAction();
  const [fullName, setFullName] = useState(person.fullName || ""), [phone, setPhone] = useState(person.phone || "");
  return <details className="mt-4 text-sm"><summary className="cursor-pointer font-bold text-teal">{t("تعديل بيانات الموظف", "Edit staff contact details")}</summary>
    <form className="mt-4 grid gap-4" onSubmit={event => { event.preventDefault(); void action.run(async () => { await api(`/v1/admin/staff/${person.id}`, { method: "PATCH", token, body: { fullName, phone } }); refresh(); }); }}>
      <Alert>{action.error}</Alert>
      <Field label={t("الاسم الكامل", "Full name")}><input className={field} required minLength={2} maxLength={150} value={fullName} onChange={e => setFullName(e.target.value)} /></Field>
      <Field label={t("رقم الهاتف", "Phone number")}><input className={field} required type="tel" dir="ltr" minLength={5} maxLength={40} value={phone} onChange={e => setPhone(e.target.value)} /></Field>
      <Button type="submit" busy={action.busy}>{t("حفظ بيانات الموظف", "Save staff details")}</Button>
    </form>
  </details>;
}
function Assignments({
  person,
  props,
  onSaved,
}: {
  person: Person;
  props: OperationsProps;
  onSaved: () => void;
}) {
  const { t, name } = useLocale(),
    action = useAction(),
    [ids, setIds] = useState(person.hotelIds || []);
  return (
    <details className="mt-4 text-sm">
      <summary className="cursor-pointer font-bold text-teal">
        {t("الفنادق المكلّف بها", "Hotel assignments", "Otel atamaları")}
      </summary>
      <div className="mt-4 grid gap-3">
        {props.hotels.map((h) => (
          <label key={h.id} className="flex items-center gap-3">
            <input
              className="h-5 w-5 accent-teal"
              type="checkbox"
              checked={ids.includes(h.id)}
              onChange={(e) =>
                setIds((current) =>
                  e.target.checked
                    ? [...current, h.id]
                    : current.filter((id) => id !== h.id),
                )
              }
            />
            {name(h)}
          </label>
        ))}
        <Alert>{action.error}</Alert>
        <Button
          variant="secondary"
          disabled={!ids.length}
          busy={action.busy}
          onClick={() =>
            void action.run(async () => {
              await api(`/v1/admin/staff/${person.id}/hotels`, {
                method: "PUT",
                token: props.token,
                body: { hotelIds: ids },
              });
              onSaved();
            })
          }
        >
          {t("حفظ التكليفات", "Save assignments", "Atamaları kaydet")}
        </Button>
      </div>
    </details>
  );
}
function CredentialReset({ person, token }: { person: Person; token: string }) {
  const { t } = useLocale(),
    action = useAction(),
    [value, setValue] = useState({
      adminPassword: "",
      newPassword: "",
      resetTotp: false,
      note: "",
    }),
    [secret, setSecret] = useState("");
  async function reset(event: FormEvent) {
    event.preventDefault();
    await action.run(
      async () => {
        const response = await api<{ totpSecret?: string }>(
          `/v1/admin/staff/${person.id}/reset-credentials`,
          { method: "POST", token, body: value },
        );
        setSecret(response.totpSecret || "");
        setValue({
          adminPassword: "",
          newPassword: "",
          resetTotp: false,
          note: "",
        });
      },
      t(
        "تم تغيير بيانات الدخول وإبطال جلسات الموظف.",
        "Credentials changed and staff sessions revoked.",
        "Kimlik bilgileri değiştirildi, oturumlar kapatıldı.",
      ),
    );
  }
  return (
    <details className="mt-4 text-sm">
      <summary className="cursor-pointer font-bold text-olive">
        {t(
          "إعادة ضبط بيانات الدخول",
          "Reset staff credentials",
          "Personel girişini sıfırla",
        )}
      </summary>
      <form className="mt-5 grid gap-4" onSubmit={reset}>
        <Alert>{action.error}</Alert>
        <Alert success>{action.notice}</Alert>
        <p className="text-xs leading-7 text-coffee/60">
          {t(
            "يتطلب كلمة مرور المدير الحالية. تُبطل كل جلسات الموظف.",
            "Requires admin reauthentication. All staff sessions will be revoked.",
            "Yönetici doğrulaması gerekir. Personel oturumları kapatılır.",
          )}
        </p>
        <Field
          label={t(
            "كلمة مرور المدير الحالية",
            "Current admin password",
            "Yönetici parolası",
          )}
        >
          <PasswordInput
            className={field}
            required
            type="password"
            autoComplete="current-password"
            value={value.adminPassword}
            onChange={(e) =>
              setValue((v) => ({ ...v, adminPassword: e.target.value }))
            }
          />
        </Field>
        <Field
          label={t(
            "كلمة المرور الجديدة للموظف (12 حرفًا فأكثر)",
            "New staff password (12+ characters)",
            "Yeni personel parolası (12+ karakter)",
          )}
        >
          <PasswordInput
            className={field}
            required
            type="password"
            minLength={12}
            maxLength={200}
            autoComplete="new-password"
            value={value.newPassword}
            onChange={(e) =>
              setValue((v) => ({ ...v, newPassword: e.target.value }))
            }
          />
        </Field>
        <Field label={t("سبب الإجراء", "Reason / audit note", "İşlem nedeni")}>
          <textarea
            className={field}
            required
            minLength={5}
            maxLength={2000}
            value={value.note}
            onChange={(e) => setValue((v) => ({ ...v, note: e.target.value }))}
          />
        </Field>
        <label className="flex gap-3">
          <input
            type="checkbox"
            className="h-5 w-5 accent-teal"
            checked={value.resetTotp}
            onChange={(e) =>
              setValue((v) => ({ ...v, resetTotp: e.target.checked }))
            }
          />
          {t(
            "إصدار سر تحقق جديد",
            "Reset authenticator secret",
            "Doğrulayıcı sırrını sıfırla",
          )}
        </label>
        <Button type="submit" busy={action.busy}>
          {t(
            "إعادة الضبط وإبطال الجلسات",
            "Reset & revoke sessions",
            "Sıfırla ve oturumları kapat",
          )}
        </Button>
        {secret && <Secret value={secret} clear={() => setSecret("")} />}
      </form>
    </details>
  );
}
function Secret({ value, clear }: { value: string; clear: () => void }) {
  const { t } = useLocale();
  return (
    <div className="rounded-2xl border border-amber-200 bg-amber-50 p-4">
      <p className="text-sm leading-7">
        {t(
          "يُعرض هذا السر مرة واحدة. شاركه مع الموظف بأمان ثم أخفه.",
          "Shown once. Share securely with verified staff, then dismiss it.",
          "Bir kez gösterilir. Güvenle paylaşın, sonra gizleyin.",
        )}
      </p>
      <code className="my-3 block break-all" dir="ltr">
        {value}
      </code>
      <Button variant="secondary" onClick={clear}>
        {t(
          "تم الحفظ — إخفاء السر",
          "Saved securely · dismiss",
          "Kaydedildi · gizle",
        )}
      </Button>
    </div>
  );
}
export function People(
  props: OperationsProps & { kind: "staff" | "customers" },
) {
  const { t, name, language } = useLocale(),
    action = useAction(),
    [offset, setOffset] = useState(0),
    [email, setEmail] = useState(""),
    [password, setPassword] = useState(""),
    [fullName, setFullName] = useState(""),
    [phone, setPhone] = useState(""),
    [search, setSearch] = useState(""),
    [searchInput, setSearchInput] = useState(""),
    [confirm, setConfirm] = useState<Person | null>(null),
    [hotelIds, setHotelIds] = useState<string[]>([]),
    [secret, setSecret] = useState("");
  const list = useResource<
    Record<string, Person[]> & { pagination: Pagination }
  >(`/v1/admin/${props.kind}?limit=20&offset=${offset}&search=${encodeURIComponent(search)}`, props.token);
  async function setActive(person: Person) {
    await action.run(async () => {
      await api(`/v1/admin/${props.kind}/${person.id}`, { method: "PATCH", token: props.token, body: { isActive: !person.isActive } });
      setConfirm(null);
      list.refresh();
    }, t("تم تحديث الحساب.", "Account updated."));
  }
  async function create(event: FormEvent) {
    event.preventDefault();
    await action.run(
      async () => {
        const result = await api<{ totpSecret: string }>("/v1/admin/staff", {
          method: "POST",
          token: props.token,
          body: { email, password, hotelIds, fullName, phone },
        });
        setSecret(result.totpSecret);
        setEmail("");
        setPassword("");
        setFullName("");
        setPhone("");
        setHotelIds([]);
        list.refresh();
      },
      t(
        "تم إنشاء حساب الموظف.",
        "Staff account created.",
        "Personel hesabı oluşturuldu.",
      ),
    );
  }
  return (
    <div className="grid gap-6">
      {props.kind === "staff" && props.role === "admin" && <HotelBookingEmails {...props} />}
      <Alert>{action.error || list.error}</Alert>
      <Alert success>{action.notice}</Alert>
      {confirm && <Confirmation title={t("تعطيل الحساب؟", "Deactivate account?")} busy={action.busy} onCancel={() => setConfirm(null)} onConfirm={() => void setActive(confirm)}>
        {confirm.fullName && <p>{confirm.fullName}</p>}
        <p className="break-all" dir="ltr">{confirm.email}</p>
        <p>{t("سيُمنع تسجيل الدخول وستُبطل الجلسات الحالية. الحجوزات المدفوعة تبقى محفوظة. يمكنك إعادة تفعيل الحساب لاحقًا.", "Sign-in will be blocked and current sessions revoked. Paid bookings remain intact. You can reactivate the account later.")}</p>
        <Alert>{action.error}</Alert>
      </Confirmation>}
      <Panel
        title={
          props.kind === "staff"
            ? t("فريق الفنادق", "Hotel staff", "Otel personeli")
            : t("حسابات العملاء", "Customer accounts", "Misafir hesapları")
        }
        subtitle={t(
          "تعطيل الحساب يُبطل جلساته؛ لا يغيّر حجوزاته المدفوعة.",
          "Disabling an account revokes its sessions, not its paid bookings.",
          "Hesabı devre dışı bırakmak ücretli rezervasyonu iptal etmez.",
        )}
        action={<Refresh onClick={list.refresh} busy={list.loading} />}
      >
        <form className="mb-5 flex flex-wrap items-end gap-3" onSubmit={event => { event.preventDefault(); setSearch(searchInput.trim()); setOffset(0); }}>
          <div className="min-w-0 flex-1"><Field label={t("البحث بالاسم أو الهاتف أو البريد أو رقم الحساب", "Search name, phone, email or account ID")}><input type="search" className={field} value={searchInput} maxLength={150} onChange={e => { setSearchInput(e.target.value); if (!e.target.value) { setSearch(""); setOffset(0); } }} /></Field></div>
          <Button type="submit">{t("بحث", "Search")}</Button>
        </form>
        {list.loading ? (
          <Loading />
        ) : !list.data?.[props.kind].length ? (
          <Empty
            title={t(
              "لا توجد حسابات مطابقة",
              "No matching accounts",
              "Henüz hesap yok",
            )}
          />
        ) : (
          <div className="grid gap-4">
            {list.data[props.kind].map((person) => (
              <article
                className="rounded-2xl border border-coffee/10 p-5"
                key={person.id}
              >
                <div className="flex flex-wrap justify-between gap-3">
                  <strong className="break-all text-sm" dir="ltr">
                    {person.email}
                  </strong>
                  <Status value={person.isActive ? "active" : "inactive"} />
                </div>
                <dl className="portal-details mt-4 text-sm">
                  <dt>{t("الاسم", "Name")}</dt><dd>{person.fullName || t("غير متوفر", "Not provided")}</dd>
                  <dt>{t("الهاتف", "Phone")}</dt><dd dir="ltr">{person.phone || t("غير متوفر", "Not provided")}</dd>
                  <dt>{t("تاريخ إنشاء الحساب", "Account created")}</dt><dd>{new Date(person.createdAt).toLocaleDateString(language)}</dd>
                  <dt>{t("رقم الحساب", "Account ID")}</dt><dd className="break-all font-mono text-xs" dir="ltr">{person.id}</dd>
                  {props.kind === "customers" && <><dt>{t("الحجوزات المرتبطة", "Linked bookings")}</dt><dd>{person.bookingCount ?? 0}</dd><dt>{t("وصول أحدث حجز مرتبط", "Latest linked booking arrival")}</dt><dd>{person.lastCheckIn ? new Date(person.lastCheckIn).toLocaleDateString(language, { timeZone: "Asia/Riyadh" }) : t("لا يوجد حجز مرتبط", "No linked booking")}</dd></>}
                </dl>
                {props.kind === "customers" && <p className="mt-3 text-xs leading-6 text-coffee/60">{person.contactSource === 'profile' ? t('بيانات صاحب الحساب من ملفه الشخصي.', 'Account holder’s contact details from their profile.') : t('بيانات قديمة من حجز مرتبط، وقد تخص ضيفًا آخر. اطلب من العميل إكمال ملفه الشخصي.', 'Legacy contact details from a linked booking may describe another guest. Ask the customer to complete their profile.')}</p>}
                <Button
                  variant="secondary"
                  className="mt-4"
                  busy={action.busy}
                  onClick={() => person.isActive ? setConfirm(person) : void setActive(person)}
                >
                  {person.isActive
                    ? t(
                        "تعطيل الحساب وإبطال جلساته",
                        "Disable & revoke sessions",
                        "Devre dışı bırak",
                      )
                    : t("تفعيل الحساب", "Activate account", "Aktif et")}
                </Button>
                {props.kind === "staff" && (
                  <>
                    <ContactEditor person={person} token={props.token} refresh={list.refresh} />
                    <Assignments
                      person={person}
                      props={props}
                      onSaved={list.refresh}
                    />
                    <CredentialReset person={person} token={props.token} />
                  </>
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
      {props.kind === "staff" && (
        <Panel
          title={t("إضافة موظف", "Add staff member", "Personel ekle")}
          action={<Plus className="text-olive" />}
        >
          <form className="grid gap-4" onSubmit={create}>
            <Field label={t("الاسم الكامل", "Full name")}><input className={field} required minLength={2} maxLength={150} value={fullName} onChange={e => setFullName(e.target.value)} /></Field>
            <Field label={t("رقم الهاتف", "Phone number")}><input className={field} required type="tel" dir="ltr" minLength={5} maxLength={40} value={phone} onChange={e => setPhone(e.target.value)} /></Field>
            <Field label={t("البريد الإلكتروني", "Email", "E-posta")}>
              <input
                type="email"
                required
                className={field}
                dir="ltr"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
              />
            </Field>
            <Field
              label={t(
                "كلمة مرور أولية (16 حرفًا فأكثر)",
                "Initial password (16+ characters)",
                "İlk parola (16+ karakter)",
              )}
            >
              <PasswordInput
                type="password"
                required
                minLength={16}
                maxLength={200}
                className={field}
                autoComplete="new-password"
                value={password}
                onChange={(e) => setPassword(e.target.value)}
              />
            </Field>
            <fieldset className="rounded-2xl border border-coffee/10 p-4">
              <legend className="px-2 text-sm font-bold">
                {t("الفنادق المكلّف بها", "Assigned hotels", "Atanan oteller")}
              </legend>
              <div className="grid gap-3">
                {props.hotels.map((h) => (
                  <label className="flex items-center gap-3 text-sm" key={h.id}>
                    <input
                      className="h-5 w-5 accent-teal"
                      type="checkbox"
                      checked={hotelIds.includes(h.id)}
                      onChange={(e) =>
                        setHotelIds((ids) =>
                          e.target.checked
                            ? [...ids, h.id]
                            : ids.filter((id) => id !== h.id),
                        )
                      }
                    />
                    {name(h)}
                  </label>
                ))}
              </div>
            </fieldset>
            <Button
              type="submit"
              busy={action.busy}
              disabled={!hotelIds.length}
            >
              {t(
                "إنشاء حساب الموظف",
                "Create staff account",
                "Personel hesabı oluştur",
              )}
            </Button>
            {secret && <Secret value={secret} clear={() => setSecret("")} />}
          </form>
        </Panel>
      )}
    </div>
  );
}
export function Security({
  token,
  role,
  onChanged,
}: {
  token: string;
  role: 'admin' | 'hotel_staff';
  onChanged: () => void;
}) {
  const { t } = useLocale(),
    action = useAction(),
    [value, setValue] = useState({
      currentPassword: "",
      totp: "",
      newPassword: "",
    });
  async function save(event: FormEvent) {
    event.preventDefault();
    await action.run(async () => {
      await api("/v1/auth/password", { method: "POST", token, body: {currentPassword:value.currentPassword,newPassword:value.newPassword,...(role==='hotel_staff'?{totp:value.totp}:{})} });
      setValue({ currentPassword: "", totp: "", newPassword: "" });
      onChanged();
    });
  }
  return (
    <Panel
      title={t("أمان حسابك", "Account security", "Hesap güvenliği")}
      subtitle={t(
        "تغيير كلمة المرور يُبطل كل جلساتك، ويتطلب تسجيل الدخول مجددًا.",
        "Changing your password revokes all sessions. You will need to sign in again.",
        "Parola değişikliği tüm oturumları kapatır.",
      )}
      action={<ShieldCheck className="text-olive" />}
    >
      <Alert>{action.error}</Alert>
      <form onSubmit={save} className="grid max-w-xl gap-4">
        <Field
          label={t("كلمة المرور الحالية", "Current password", "Mevcut parola")}
        >
          <PasswordInput
            className={field}
            required
            type="password"
            autoComplete="current-password"
            value={value.currentPassword}
            onChange={(e) =>
              setValue((v) => ({ ...v, currentPassword: e.target.value }))
            }
          />
        </Field>
        {role === 'hotel_staff' && <Field
          label={t(
            "رمز التحقق (6 أرقام)",
            "Authenticator code (6 digits)",
            "Doğrulama kodu (6 hane)",
          )}
        >
          <input
            className={field}
            required
            pattern="[0-9]{6}"
            inputMode="numeric"
            autoComplete="one-time-code"
            maxLength={6}
            value={value.totp}
            onChange={(e) => setValue((v) => ({ ...v, totp: e.target.value }))}
          />
        </Field>}
        <Field
          label={t(
            "كلمة المرور الجديدة (12 حرفًا فأكثر)",
            "New password (12+ characters)",
            "Yeni parola (12+ karakter)",
          )}
        >
          <PasswordInput
            className={field}
            required
            type="password"
            autoComplete="new-password"
            minLength={12}
            maxLength={200}
            value={value.newPassword}
            onChange={(e) =>
              setValue((v) => ({ ...v, newPassword: e.target.value }))
            }
          />
        </Field>
        <Button type="submit" busy={action.busy}>
          {t(
            "تغيير كلمة المرور والخروج",
            "Change password & sign out",
            "Parolayı değiştir ve çıkış yap",
          )}
        </Button>
      </form>
    </Panel>
  );
}
