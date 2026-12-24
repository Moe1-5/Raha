import { useEffect, useRef, useState } from "react";
import { Clock3, CreditCard, ShieldCheck } from "lucide-react";
import { api, sar, isUuid } from "../api";
import { useLocale } from "../shared/Locale";
import { Alert, Button, Panel } from "../shared/ui";
import { checkoutExpired, checkoutRemaining } from "./booking-state";
import type { WhatsAppQuoteDetails } from "./whatsapp-quote";
export type Checkout = {
  id: string;
  clientToken: string;
  amountHalalas: number;
  subtotalHalalas?:number;
  discountHalalas?:number;
  discountCode?:string|null;
  currency: string;
  expiresAt: string;
  mode: string;
  publishableKey?: string;
  whatsappNumber?: string;
  whatsappQuote?: string;
  whatsappDetails?: WhatsAppQuoteDetails;
};
export type Confirmation = {
  status: string;
  bookingId?: string;
  accessToken?: string;
  accessRecoveryRequired?: boolean;
  whatsappCheckout?: Checkout;
};
type ProviderWindow = Window & {
  Moyasar?: { init(config: Record<string, unknown>): void };
};
let providerPromise: Promise<void> | undefined;
function loadProvider() {
  return (providerPromise ??= new Promise<void>((resolve, reject) => {
    if ((window as ProviderWindow).Moyasar) {
      resolve();
      return;
    }
    const css = document.createElement("link");
    css.rel = "stylesheet";
    css.href = "https://cdn.moyasar.com/mpf/1.15.0/moyasar.css";
    document.head.appendChild(css);
    const script = document.createElement("script");
    script.src = "https://cdn.moyasar.com/mpf/1.15.0/moyasar.js";
    script.async = true;
    const fail = () => {
      clearTimeout(timer);
      providerPromise = undefined;
      script.remove();
      reject(
        new Error(
          "Payment form could not load. Check payment status before retrying.",
        ),
      );
    };
    const timer = setTimeout(fail, 20000);
    script.onload = () => {
      clearTimeout(timer);
      if ((window as ProviderWindow).Moyasar) resolve();
      else fail();
    };
    script.onerror = fail;
    document.head.appendChild(script);
  }));
}
export function PaymentPanel({
  checkout,
  onResult,
  onCheck,
  checking,
}: {
  checkout: Checkout;
  onResult: (value: Confirmation) => void;
  onCheck: () => void;
  checking: boolean;
}) {
  const { t, language } = useLocale();
  const element = useRef<HTMLDivElement>(null);
  const [remaining, setRemaining] = useState(
      checkoutRemaining(checkout.expiresAt),
    ),
    [error, setError] = useState(""),
    [busy, setBusy] = useState(false);
  const expired = remaining <= 0;
  useEffect(() => {
    setRemaining(checkoutRemaining(checkout.expiresAt));
    const timer = setInterval(
      () => setRemaining(checkoutRemaining(checkout.expiresAt)),
      1000,
    );
    return () => clearInterval(timer);
  }, [checkout.expiresAt]);
  useEffect(() => {
    if (checkout.mode !== "moyasar" || !checkout.publishableKey || expired)
      return;
    let cancelled = false;
    loadProvider()
      .then(() => {
        if (cancelled || !element.current) return;
        (window as ProviderWindow).Moyasar?.init({
          element: element.current,
          amount: checkout.amountHalalas,
          currency: "SAR",
          description: `Rihlat Al Raha booking ${checkout.id}`,
          publishable_api_key: checkout.publishableKey,
          callback_url: `${window.location.origin}/checkout?checkout=${checkout.id}`,
          metadata: { checkout_id: checkout.id },
          language: language === "ar" ? "ar" : "en",
          methods: ["creditcard"],
          supported_networks: ["mada", "visa", "mastercard"],
          fixed_width: false,
          on_initiating: () => !checkoutExpired(checkout.expiresAt),
          // Preserve only the payment reference before a redirect can be interrupted.
          // This is not confirmation; the backend still verifies the payment.
          on_completed: (payment: { id?: string }) => {
            if (payment.id && isUuid(payment.id))
              sessionStorage.setItem(`raha-payment:${checkout.id}`, payment.id);
          },
          on_failure: () =>
            setError(
              t(
                "تعذر إتمام الدفع. تحقق من حالة الدفع قبل إعادة المحاولة، خاصة إذا خُصم المبلغ.",
                "Payment could not complete. Check payment status before retrying, especially if you were charged.",
                "Ödeme tamamlanamadı. Tekrar denemeden önce ödeme durumunu kontrol edin.",
              ),
            ),
        });
      })
      .catch((e) => {
        if (!cancelled) setError(e.message);
      });
    return () => {
      cancelled = true;
      if (element.current) element.current.replaceChildren();
    };
  }, [checkout, language, expired]);
  async function demo() {
    if (busy || checkoutExpired(checkout.expiresAt)) return;
    setBusy(true);
    setError("");
    try {
      onResult(
        await api<Confirmation>(
          `/v1/dev/checkout-sessions/${checkout.id}/complete`,
          { method: "POST", checkoutToken: checkout.clientToken },
        ),
      );
    } catch (e) {
      setError((e as Error).message);
    } finally {
      setBusy(false);
    }
  }
  return (
    <Panel
      title={t(
        "أكمل حجزك بأمان",
        "Complete your booking securely",
        "Rezervasyonunuzu güvenle tamamlayın",
      )}
      action={<CreditCard className="text-olive" />}
    >
      <Alert>{error}</Alert>
      {!!checkout.discountHalalas&&<p className="mb-4 text-sm text-teal">{t('قبل الخصم','Before discount','İndirim öncesi')}: {sar(checkout.subtotalHalalas||0,language)} · {checkout.discountCode}: −{sar(checkout.discountHalalas,language)}</p>}
      <div className="mb-6 flex flex-wrap items-center justify-between gap-3">
        <strong className="text-3xl text-teal">
          {sar(checkout.amountHalalas, language)}
        </strong>
        <span
          role="timer"
          className="flex items-center gap-2 rounded-full bg-fawn-soft px-4 py-2 text-sm"
        >
          <Clock3 size={16} />
          {Math.floor(remaining / 60000)}:
          {String(Math.floor(remaining / 1000) % 60).padStart(2, "0")}
        </span>
      </div>
      {expired ? (
        <Alert>
          {t(
            "انتهت مهلة الحجز. تحقق من حالة الدفع أولاً قبل بدء حجز جديد.",
            "The hold has expired. Check payment status before starting another booking.",
            "Süre doldu. Yeni rezervasyondan önce ödeme durumunu kontrol edin.",
          )}
        </Alert>
      ) : checkout.mode === "mock" ? (
        <>
          <Alert>
            {t(
              "وضع تجريبي محلي — لا يتم خصم أي مبلغ.",
              "LOCAL DEMO — no money will be charged.",
              "YEREL DEMO — ücret alınmaz.",
            )}
          </Alert>
          <Button busy={busy} onClick={demo}>
            {t(
              "تأكيد تجريبي دون دفع",
              "Confirm demo · no charge",
              "Demo onayı · ücretsiz",
            )}
          </Button>
        </>
      ) : checkout.mode === "moyasar" ? (
        <div ref={element} dir="ltr" className="min-h-32" />
      ) : (
        <Alert>
          {t(
            "الدفع غير متاح حاليًا.",
            "Checkout is unavailable.",
            "Ödeme şu anda kullanılamıyor.",
          )}
        </Alert>
      )}
      <p className="mt-5 flex items-start gap-2 text-xs leading-7 text-coffee/60">
        <ShieldCheck size={18} className="mt-1 shrink-0" />
        {t(
          "بيانات البطاقة تذهب مباشرة إلى ميسر. لا نؤكد الحجز إلا بعد التحقق من الدفع.",
          "Card details go directly to Moyasar. A booking is confirmed only after server verification.",
          "Kart bilgileri doğrudan Moyasar’a gider. Rezervasyon ödeme doğrulanınca onaylanır.",
        )}
      </p>
      <Button
        variant="secondary"
        className="mt-4"
        busy={checking}
        onClick={onCheck}
      >
        {t(
          "تحقق من حالة الدفع",
          "Check payment status",
          "Ödeme durumunu kontrol et",
        )}
      </Button>
    </Panel>
  );
}
