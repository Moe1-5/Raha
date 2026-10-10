import { useEffect, useId, useRef } from "react";
import { UserRound, X, BookmarkCheck } from "lucide-react";
import { useLocale } from "../shared/Locale";
import { loginHref } from "../shared/auth-routing";

export function AccountInvitation({
  bookingId,
  enabled,
}: {
  bookingId: string;
  enabled: boolean;
}) {
  const { t } = useLocale(),
    headingId = useId();
  const dialog = useRef<HTMLDialogElement>(null);
  const previousOverflow = useRef("");
  const key = `raha-account-invitation:${bookingId}`;
  useEffect(() => {
    if (!enabled || sessionStorage.getItem(key)) return;
    const element = dialog.current;
    if (!element) return;
    element.showModal();
    previousOverflow.current = document.body.style.overflow;
    document.body.style.overflow = "hidden";
    return () => {
      element.close();
      document.body.style.overflow = previousOverflow.current;
    };
  }, [enabled, key]);
  function dismiss() {
    sessionStorage.setItem(key, "dismissed");
    dialog.current?.close();
    document.body.style.overflow = previousOverflow.current;
  }
  const next = `/account?booking=${bookingId}&claim=1`;
  return (
    <dialog
      ref={dialog}
      aria-labelledby={headingId}
      onCancel={dismiss}
      className="m-auto max-h-[90dvh] w-[calc(100%_-_2rem)] max-w-lg overflow-y-auto rounded-4xl border border-coffee/10 bg-paper p-6 text-coffee shadow-card backdrop:bg-coffee-deep/50 backdrop:backdrop-blur-sm sm:p-8"
    >
      <div className="mb-5 flex items-center justify-between gap-4">
        <span className="grid h-14 w-14 place-items-center rounded-2xl bg-fawn-soft text-teal">
          <UserRound size={27} />
        </span>
        <button
          type="button"
          onClick={dismiss}
          autoFocus
          aria-label={t("إغلاق", "Close", "Kapat")}
          className="grid h-11 w-11 place-items-center rounded-full border border-coffee/10 hover:bg-fawn-soft"
        >
          <X size={20} />
        </button>
      </div>
      <p className="mb-2 flex items-center gap-2 text-sm text-teal">
        <BookmarkCheck size={18} />
        {t(
          "حجزك مؤكد",
          "Your booking is confirmed",
          "Rezervasyonunuz onaylandı",
        )}
      </p>
      <h2 id={headingId} className="text-2xl font-extrabold leading-[1.6]">
        {t(
          "اجمع حجوزاتك في مكان واحد.",
          "Keep your stays in one place.",
          "Rezervasyonlarınız tek yerde.",
        )}
      </h2>
      <p className="my-5 text-sm leading-8 text-coffee/65">
        {t(
          "إنشاء الحساب اختياري. استخدم بريد الحجز نفسه وتحقق منه لربط هذا الحجز بحسابك ومراسلة الدعم بسهولة. يمكنك متابعة الحجز كضيف أيضًا.",
          "An account is optional. Use and verify the same booking email to securely link this stay to your account and contact support. You can also continue as a guest.",
          "Hesap isteğe bağlıdır. Rezervasyon e-postanızı doğrulayarak konaklamayı hesabınıza güvenle bağlayın. Misafir olarak da devam edebilirsiniz.",
        )}
      </p>
      <div className="grid gap-3">
        <a
          className="portal-button portal-button-primary"
          href={loginHref(next, true)}
          onClick={dismiss}
        >
          {t(
            "إنشاء حساب وحفظ حجزي",
            "Create account & keep my booking",
            "Hesap oluştur ve rezervasyonu kaydet",
          )}
        </a>
        <a
          className="portal-button portal-button-secondary"
          href={loginHref(next)}
          onClick={dismiss}
        >
          {t(
            "لدي حساب بالفعل",
            "I already have an account",
            "Zaten hesabım var",
          )}
        </a>
        <button
          type="button"
          onClick={dismiss}
          className="min-h-11 text-sm text-olive underline underline-offset-4"
        >
          {t(
            "ليس الآن، متابعة كضيف",
            "Not now · continue as a guest",
            "Şimdi değil · misafir olarak devam",
          )}
        </button>
      </div>
    </dialog>
  );
}
