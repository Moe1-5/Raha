import { useEffect, useId, useLayoutEffect, useRef, useState, type InputHTMLAttributes, type TextareaHTMLAttributes, type ReactNode } from "react";
import { Eye, EyeOff } from "lucide-react";
import { useLocale } from "./Locale";
import { Button, Field } from './ui';

export function GrowingTextarea(props: TextareaHTMLAttributes<HTMLTextAreaElement>) {
  const ref = useRef<HTMLTextAreaElement>(null);
  useLayoutEffect(() => {
    const element = ref.current;
    if (!element) return;
    const resize = () => {
      element.style.height = "auto";
      element.style.height = `${Math.max(128, element.scrollHeight + 2)}px`;
    };
    resize();
    // Observe width changes without observing the height we change ourselves.
    let width = element.getBoundingClientRect().width;
    const widthObserver = new ResizeObserver(() => {
      const next = element.getBoundingClientRect().width;
      if (next !== width) { width = next; resize(); }
    });
    widthObserver.observe(element);
    return () => widthObserver.disconnect();
  }, [props.value]);
  return <textarea {...props} ref={ref} rows={4} style={{ ...props.style, minHeight: 128, overflowY: "hidden", resize: "none" }} />;
}

export function PasswordInput(props: InputHTMLAttributes<HTMLInputElement>) {
  const [visible, setVisible] = useState(false);
  const { t } = useLocale();
  return <div className="relative min-w-0">
    <input {...props} type={visible ? "text" : "password"} className={`${props.className || "portal-input"} !pe-14`} />
    <button type="button" disabled={props.disabled} className="absolute inset-y-0 end-0 flex w-12 items-center justify-center rounded-e-2xl text-teal focus-visible:ring-2 focus-visible:ring-teal" aria-pressed={visible} aria-label={visible ? t("إخفاء كلمة المرور", "Hide password") : t("إظهار كلمة المرور", "Show password")} onClick={() => setVisible(!visible)}>
      {visible ? <EyeOff size={20} /> : <Eye size={20} />}
    </button>
  </div>;
}

export function Confirmation({ title, children, busy, onCancel, onConfirm, confirmLabel, confirmDisabled = false, cancelLabel, variant = "danger" }: { title: string; children: ReactNode; busy: boolean; onCancel: () => void; onConfirm: () => void; confirmLabel?: string; confirmDisabled?: boolean; cancelLabel?: string; variant?: "primary" | "danger" }) {
  const ref = useRef<HTMLDialogElement>(null);
  const titleId = useId();
  const { t } = useLocale();
  useLayoutEffect(() => {
    const dialog = ref.current!;
    dialog.showModal();
    return () => dialog.close();
  }, []);
  return <dialog ref={ref} aria-labelledby={titleId} aria-busy={busy} onCancel={event => { event.preventDefault(); if (!busy) onCancel(); }} className="w-[calc(100%-2rem)] max-w-lg rounded-3xl border border-coffee/10 bg-paper p-6 text-coffee shadow-xl backdrop:bg-coffee/40">
    <h2 id={titleId} className="text-xl font-extrabold">{title}</h2>
    <div className="my-5 text-sm leading-8">{children}</div>
    <div className="flex flex-wrap gap-3">
      <button autoFocus type="button" className="portal-button portal-button-secondary" disabled={busy} onClick={onCancel}>{cancelLabel || t("رجوع", "Go back", 'Geri dön')}</button>
      <button type="button" className={`portal-button portal-button-${variant}`} disabled={busy || confirmDisabled} onClick={onConfirm}>{busy ? t("جارٍ الحفظ…", "Saving…", "Kaydediliyor…") : confirmLabel || t("تأكيد تعطيل الحساب", "Confirm deactivation")}</button>
    </div>
  </dialog>;
}

/** Draft-only toolbar. Submission still uses the containing form's validation. */
export function UpdateControls({ busy, disabled, onDiscard }: { busy: boolean; disabled?: boolean; onDiscard: () => void }) {
  const { t } = useLocale();
  const ref = useRef<HTMLDivElement>(null), discard = useRef(onDiscard), saving = useRef(busy);
  discard.current = onDiscard; saving.current = busy;
  useEffect(() => {
    const details = ref.current?.closest('details');
    if (!details) return;
    const close = () => { if (!details.open && !saving.current) discard.current(); };
    details.addEventListener('toggle', close);
    return () => details.removeEventListener('toggle', close);
  }, []);
  return <div ref={ref} className="rounded-2xl border border-teal/20 bg-paper p-4" data-update-controls>
    <div className="flex flex-wrap gap-3">
      <Button type="submit" busy={busy} disabled={disabled}>{t('تحديث', 'Update', 'Güncelle')}</Button>
      <Button type="button" variant="secondary" disabled={busy} onClick={onDiscard}>{t('إلغاء التغييرات', 'Discard changes', 'Değişiklikleri iptal et')}</Button>
    </div>
    <p className="mt-3 text-sm text-coffee/70">{t('التغييرات غير محفوظة حتى تؤكد التحديث بكلمة المرور. الإلغاء أو مغادرة النموذج يتجاهلها.', 'Changes stay unsaved until you confirm Update with your password. Discarding or leaving the form removes them.', 'Değişiklikler, Güncelle işlemini parolanızla onaylayana kadar kaydedilmez. İptal etmek veya formdan ayrılmak değişiklikleri siler.')}</p>
  </div>;
}

/** Credentials exist only in this final confirmation, never in a timed unlock. */
export function PasswordConfirmation({ title, children, busy, onCancel, onConfirm }: { title: string; children: ReactNode; busy: boolean; onCancel: () => void; onConfirm: (password: string) => void }) {
  const { t } = useLocale();
  const [password, setPassword] = useState('');
  function confirm() { if (!busy && password.length > 0) onConfirm(password); }
  return <Confirmation title={title} busy={busy} onCancel={onCancel} onConfirm={confirm} confirmDisabled={!password.length}
    confirmLabel={t('تأكيد التحديث', 'Confirm update', 'Güncellemeyi onayla')} cancelLabel={t('إلغاء التغييرات', 'Discard changes', 'Değişiklikleri iptal et')}>
    {children}
    <div className="mt-5"><Field label={t('كلمة مرور المدير الحالية', 'Current admin password', 'Mevcut yönetici parolası')}>
      <PasswordInput required maxLength={200} autoComplete="current-password" disabled={busy} value={password} onChange={e => setPassword(e.target.value)}
        onKeyDown={e => { if (e.key === 'Enter') { e.preventDefault(); confirm(); } }} />
    </Field></div>
  </Confirmation>;
}
