import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  ChevronLeft,
  ChevronRight,
  LoaderCircle,
  RefreshCw,
  SearchX,
  type LucideIcon,
} from "lucide-react";
import {
  cloneElement,
  isValidElement,
  useId,
  type ButtonHTMLAttributes,
  type ReactElement,
  type ReactNode,
} from "react";
import { Brand } from "../../components/Brand";
import { AccountLink } from "../../components/AccountLink";
import { Languages, useLocale } from "./Locale";
import { localizeError } from "./error-messages";
export const field = "portal-input";
export function Button({
  children,
  busy,
  variant = "primary",
  ...props
}: ButtonHTMLAttributes<HTMLButtonElement> & {
  busy?: boolean;
  variant?: "primary" | "secondary" | "danger";
}) {
  return (
    <button
      type="button"
      {...props}
      disabled={props.disabled || busy}
      className={`portal-button portal-button-${variant} ${props.className || ""}`}
    >
      {busy && (
        <LoaderCircle size={17} className="animate-spin" aria-hidden="true" />
      )}
      {children}
    </button>
  );
}
export function Field({
  label,
  children,
  hint,
}: {
  label: string;
  children: ReactNode;
  hint?: string;
}) {
  const id = useId(),
    hintId = `${id}-hint`;
  const control = isValidElement(children)
    ? cloneElement(
        children as ReactElement<{ id?: string; "aria-describedby"?: string }>,
        { id, "aria-describedby": hint ? hintId : undefined },
      )
    : children;
  return (
    <div className="grid min-w-0 content-start gap-2 text-sm font-bold">
      <label htmlFor={id}>{label}</label>
      {control}
      {hint && (
        <span
          id={hintId}
          className="text-xs font-normal leading-6 text-coffee/60"
        >
          {hint}
        </span>
      )}
    </div>
  );
}
export function Panel({
  title,
  subtitle,
  children,
  action,
  className = "",
}: {
  title?: string;
  subtitle?: string;
  children: ReactNode;
  action?: ReactNode;
  className?: string;
}) {
  return (
    <section className={`portal-panel ${className}`}>
      {(title || action) && (
        <div className="mb-6 flex flex-wrap items-start justify-between gap-3">
          <div>
            {title && (
              <h2 className="text-xl font-extrabold leading-8">{title}</h2>
            )}
            {subtitle && (
              <p className="mt-1 text-sm leading-7 text-coffee/60">
                {subtitle}
              </p>
            )}
          </div>
          {action}
        </div>
      )}
      {children}
    </section>
  );
}
export function Alert({
  children,
  success = false,
}: {
  children?: ReactNode;
  success?: boolean;
}) {
  const { language } = useLocale();
  return children ? (
    <div
      role={success ? "status" : "alert"}
      className={`mb-4 flex items-start gap-3 rounded-2xl border p-4 text-sm leading-7 ${success ? "border-emerald-200 bg-emerald-50 text-emerald-900" : "border-amber-200 bg-amber-50 text-amber-900"}`}
    >
      {success ? (
        <CheckCircle2 size={20} className="mt-1 shrink-0" />
      ) : (
        <AlertCircle size={20} className="mt-1 shrink-0" />
      )}
      <div className="min-w-0 break-words">{!success && typeof children === "string" ? localizeError(children, language) : children}</div>
    </div>
  ) : null;
}
export function Empty({
  title,
  body,
  action,
}: {
  title: string;
  body?: string;
  action?: ReactNode;
}) {
  return (
    <div className="grid justify-items-center gap-3 rounded-2xl border border-dashed border-coffee/15 bg-porcelain p-8 text-center">
      <span className="grid h-14 w-14 place-items-center rounded-2xl bg-fawn-soft text-olive">
        <SearchX size={24} />
      </span>
      <h3 className="font-extrabold">{title}</h3>
      {body && (
        <p className="max-w-md text-sm leading-7 text-coffee/60">{body}</p>
      )}
      {action}
    </div>
  );
}
export function Loading() {
  const { t } = useLocale();
  return (
    <div role="status" className="grid gap-3 py-6">
      <p className="flex items-center gap-2 text-sm text-coffee/60">
        <LoaderCircle size={18} className="animate-spin" />
        {t("جارٍ التحميل…", "Loading…", "Yükleniyor…")}
      </p>
      {[1, 2, 3].map((i) => (
        <div
          key={i}
          className="h-16 animate-pulse rounded-2xl bg-fawn-soft/60"
        />
      ))}
    </div>
  );
}
export function Status({ value }: { value: string }) {
  const { t } = useLocale();
  const labels: Record<string, string> = {
    confirmed: t("مؤكد", "Confirmed", "Onaylandı"),
    cancelled: t('ملغى', 'Cancelled', 'İptal edildi'),
    paid: t('مدفوع', 'Paid', 'Ödendi'),
    refunded: t('مسترد بالكامل', 'Fully refunded', 'Tamamen iade edildi'),
    draft: t('مسودة', 'Draft', 'Taslak'),
    succeeded: t('نجح', 'Succeeded', 'Başarılı'),
    uncertain: t('غير مؤكد — يحتاج مراجعة', 'Uncertain — review required', 'Belirsiz — inceleme gerekli'),
    voided: t('مسودة ملغاة', 'Voided draft', 'İptal edilen taslak'),
    approved: t('تمت الموافقة', 'Approved', 'Onaylandı'),
    declined: t('مرفوض', 'Declined', 'Reddedildi'),
    withdrawn: t('مسحوب', 'Withdrawn', 'Geri çekildi'),
    checked_in: t("تم الوصول", "Checked in", "Giriş yapıldı"),
    checked_out: t("تمت المغادرة", "Checked out", "Çıkış yapıldı"),
    no_show: t("لم يصل", "No show", "Gelmedi"),
    pending: t("قيد الانتظار", "Pending", "Bekliyor"),
    manual_review: t("مراجعة الإدارة", "Admin review", "İncelemede"),
    expired: t("منتهي", "Expired", "Süresi doldu"),
    open: t("مفتوح", "Open", "Açık"),
    closed: t("مغلق", "Closed", "Kapalı"),
    resolved: t("تمت المعالجة", "Resolved", "Çözüldü"),
    active: t("نشط", "Active", "Aktif"),
    available: t("متاح للحجز", "Available to book", "Rezervasyona uygun"),
    inactive: t("مسودة / غير نشط", "Draft / inactive", "Taslak / pasif"),
    settled: t("تسوية مسجلة", "Settlement recorded", "Ödeme kaydı"),
    recorded: t("مسجل", "Recorded", "Kaydedildi"),
    sent: t("تم الإرسال", "Sent", "Gönderildi"),
    failed: t("فشل", "Failed", "Başarısız"),
    sending: t("جارٍ الإرسال", "Sending", "Gönderiliyor"),
  };
  const good = [
    "confirmed",
    "checked_in",
    "active",
    "available",
    "sent",
    "resolved",
    "settled",
  ].includes(value);
  return (
    <span
      className={`inline-flex max-w-full items-center gap-1.5 rounded-full px-3 py-1 text-xs font-bold leading-6 ${good ? "bg-emerald-50 text-emerald-800" : ["open", "manual_review", "pending", "failed"].includes(value) ? "bg-amber-50 text-amber-900" : "bg-fawn-soft text-olive"}`}
    >
      <span
        className={`h-1.5 w-1.5 shrink-0 rounded-full ${good ? "bg-emerald-600" : "bg-current"}`}
      />
      {labels[value] || value}
    </span>
  );
}
export function Pager({
  offset,
  next,
  busy,
  onChange,
}: {
  offset: number;
  next?: number | null;
  busy: boolean;
  onChange: (value: number) => void;
}) {
  const { t } = useLocale();
  return (
    <div className="mt-5 flex flex-wrap items-center justify-between gap-3 border-t border-coffee/10 pt-5">
      <Button
        variant="secondary"
        disabled={offset === 0 || busy}
        onClick={() => onChange(Math.max(0, offset - 20))}
      >
        <ChevronLeft size={16} />
        {t("السابق", "Previous", "Önceki")}
      </Button>
      <span className="text-xs text-coffee/60">
        {t("صفحة", "Page", "Sayfa")} {Math.floor(offset / 20) + 1}
      </span>
      <Button
        variant="secondary"
        disabled={next == null || busy}
        onClick={() => next != null && onChange(next)}
      >
        {t("التالي", "Next", "Sonraki")}
        <ChevronRight size={16} />
      </Button>
    </div>
  );
}
export function Refresh({
  onClick,
  busy,
}: {
  onClick: () => void;
  busy?: boolean;
}) {
  const { t } = useLocale();
  return (
    <Button variant="secondary" busy={busy} onClick={onClick}>
      <RefreshCw size={15} />
      {t("تحديث", "Refresh", "Yenile")}
    </Button>
  );
}
export function CustomerHeader() {
  const { t, language } = useLocale();
  return (
    <header className="sticky top-0 z-40 border-b border-coffee/10 bg-paper/95 backdrop-blur-xl">
      <div className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-3 px-4 py-4 sm:px-6">
        <Brand href="/" />
        <div className="[&_button]:min-h-10 [&_button]:min-w-8">
          <Languages />
        </div>
      </div>
      <nav className="mx-auto flex max-w-7xl flex-wrap items-center justify-between gap-2 px-4 pb-4 text-sm sm:px-6">
        <div className="flex flex-wrap gap-1">
          <a
            className="inline-flex min-h-11 items-center justify-center gap-1 rounded-full px-2 text-xs font-bold text-teal hover:bg-fawn-soft"
            href="/"
          >
            <ArrowLeft size={16} className="rtl:rotate-180" />
            {t("الموقع", "Website", "Web sitesi")}
          </a>
          <a
            className="inline-flex min-h-11 items-center justify-center rounded-full px-2 text-xs font-bold text-teal hover:bg-fawn-soft"
            href="/book"
          >
            {t("حجز إقامة", "Book a stay", "Rezervasyon")}
          </a>
        </div>
        <AccountLink language={language} />
      </nav>
    </header>
  );
}
export function PageTitle({
  eyebrow,
  title,
  body,
}: {
  eyebrow: string;
  title: string;
  body?: string;
}) {
  return (
    <div className="mb-8">
      <p className="eyebrow">{eyebrow}</p>
      <h1 className="text-3xl font-extrabold leading-[1.5] sm:text-4xl">
        {title}
      </h1>
      {body && (
        <p className="mt-3 max-w-2xl text-sm leading-8 text-coffee/60 sm:text-base">
          {body}
        </p>
      )}
    </div>
  );
}
export function Metric({
  label,
  value,
  icon: Icon,
}: {
  label: string;
  value: ReactNode;
  icon: LucideIcon;
}) {
  return (
    <div className="rounded-3xl border border-coffee/10 bg-paper p-5">
      <div className="mb-4 flex items-center justify-between gap-2 text-coffee/60">
        <span className="text-xs font-bold">{label}</span>
        <Icon size={20} className="text-olive" />
      </div>
      <p className="break-words text-2xl font-extrabold leading-9">{value}</p>
    </div>
  );
}
