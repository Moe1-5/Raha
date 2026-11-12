import { useEffect, useRef, useState, type FormEvent } from "react";
import {
  ArrowLeft,
  ArrowRight,
  BedDouble,
  CalendarDays,
  Check,
  CheckCircle2,
  Headphones,
  MapPin,
  ShieldCheck,
} from "lucide-react";
import { SiWhatsapp } from "react-icons/si";
import { api, localDay, sar, isUuid, query, type Hotel } from "./api";
import { directMessage, whatsappUrl } from "../lib/whatsapp";
import { useAction, useResource } from "./shared/hooks";
import { PortalLocale, useLocale } from "./shared/Locale";
import { readCustomer } from "./shared/customer-session";
import { HotelGallery } from "./customer/HotelGallery";
import { cityLabel } from './customer/hotel-groups';
import { AccountInvitation } from "./customer/AccountInvitation";
import { hotelContent, hotelHref, resolveHotelContent } from "./customer/hotel-content";
import { readStaySelection } from "./customer/stay-selection";
import {
  mergePaymentResult,
  stayFingerprint,
  validStay,
} from "./customer/booking-state";
import {
  Alert,
  Button,
  CustomerHeader,
  Empty,
  Field,
  Loading,
  Panel,
  Status,
  field,
} from "./shared/ui";
import {
  PaymentPanel,
  type Checkout,
  type Confirmation,
} from "./customer/PaymentPanel";
type Search = {
  hotelId: string;
  roomTypeId: string;
  checkIn: string;
  checkOut: string;
  rooms: number;
  guests: number;
  discountCode?:string;
};
type Quote = {
  available: boolean;
  totalHalalas?: number;
  subtotalHalalas?:number;
  discountHalalas?:number;
  discountCode?:string|null;
  nights?: { date: string; priceHalalas: number }[];
};
type Attempt = {
  fingerprint: string;
  holdKey: string;
  checkoutKey: string;
  holdId?: string;
};
export function BookingPage() {
  return (
    <PortalLocale>
      <BookingFlow />
    </PortalLocale>
  );
}
function BookingFlow() {
  const { t, language, name } = useLocale(),
    action = useAction();
  const catalog = useResource<{ hotels: Hotel[] }>("/v1/hotels"),
    config = useResource<{ mode: string }>("/v1/checkout/config");
  const checkoutPage =
    location.pathname === "/checkout" ||
    new URLSearchParams(location.search).has("checkout");
  const slug = location.pathname.startsWith("/hotels/")
    ? location.pathname.slice(8).replace(/\/$/, "")
    : "";
  const presentation = useResource<{ hotels: Hotel[] }>('/v1/hotel-content');
  const content = presentation.data ? presentation.data.hotels.map(resolveHotelContent).find(h => h.slug === slug) : hotelContent.find(h => h.slug === slug);
  const [search, setSearch] = useState<Search>(
    () =>
      (checkoutPage && readStaySelection()) || {
        hotelId: "",
        roomTypeId: "",
        checkIn: localDay(1),
        checkOut: localDay(2),
        rooms: 1,
        guests: 2,
      },
  );
  const [quote, setQuote] = useState<Quote | null>(null),
    [step, setStep] = useState(checkoutPage && readStaySelection() ? 1 : 0),
    [guest, setGuest] = useState({
      guestName: "",
      guestEmail: readCustomer()?.customer.email || "",
      guestPhone: "",
    });
  const [checkout, setCheckout] = useState<Checkout | null>(null),
    [result, setResult] = useState<Confirmation | null>(null),
    [accepted, setAccepted] = useState(false);
  const whatsapp = checkout ? checkout.mode === "whatsapp" : config.data?.mode === "whatsapp";
  const [resume, setResume] = useState<{
    id: string;
    token: string | null;
  } | null>(null);
  const attempt = useRef<Attempt | null>(null),
    started = useRef(false),
    customer = readCustomer();
  const hotel = catalog.data?.hotels.find((h) => h.id === search.hotelId),
    room = hotel?.roomTypes?.find((r) => r.id === search.roomTypeId);
  const displayHotel = hotel || content;
  const quoteFingerprint = useRef("");
  const restoredQuote = useRef(false);
  useEffect(() => {
    if (checkoutPage || !catalog.data) return;
    const selected = catalog.data.hotels.find((h) => h.slug === slug);
    if (selected && selected.id !== search.hotelId) {
      setSearch((s) => ({ ...s, hotelId: selected.id, roomTypeId: "" }));
      setQuote(null);
    }
  }, [catalog.data, slug, checkoutPage, search.hotelId]);
  useEffect(() => {
    if (
      !checkoutPage ||
      !room ||
      restoredQuote.current ||
      sessionStorage.getItem("raha-active-checkout") ||
      sessionStorage.getItem("raha-checkout-reference")
    )
      return;
    restoredQuote.current = true;
    void action.run(async () => {
      if (!validStay(search, room.maxGuests, localDay()))
        throw new Error(
          t(
            "اختر إقامتك من جديد.",
            "Please select your stay again.",
            "Konaklamanızı yeniden seçin.",
          ),
        );
      const fingerprint = stayFingerprint(search);
      const value = await api<Quote>(`/v1/availability?${query(search)}`);
      if (activeSearch.current !== fingerprint) return;
      setQuote(value);
      quoteFingerprint.current = fingerprint;
    });
  }, [checkoutPage, room]);
  const activeSearch = useRef(stayFingerprint(search));
  activeSearch.current = stayFingerprint(search);
  function clearCheckout() {
    sessionStorage.removeItem("raha-active-checkout");
    sessionStorage.removeItem("raha-checkout-reference");
    setResume(null);
  }
  function update<K extends keyof Search>(key: K, value: Search[K]) {
    setSearch((s) => ({
      ...s,
      [key]: value,
      ...(key === "hotelId" ? { roomTypeId: "" } : {}),
    }));
    setQuote(null);
  }
  function received(value: Confirmation) {
    setResult((previous) => mergePaymentResult(previous, value));
    if (value.bookingId && value.accessToken)
      sessionStorage.setItem(
        `raha-booking:${value.bookingId}`,
        value.accessToken,
      );
  }
  useEffect(() => {
    if (started.current) return;
    started.current = true;
    if (!checkoutPage) return;
    const params = new URLSearchParams(location.search);
    let id =
      params.get("checkout") ||
      sessionStorage.getItem("raha-checkout-reference");
    const saved = sessionStorage.getItem("raha-active-checkout");
    if (saved) {
      try {
        const value = JSON.parse(saved) as Checkout;
        if (isUuid(value.id) && value.clientToken && (!id || id === value.id)) {
          id ||= value.id;
          setCheckout(value);
          setStep(2);
        }
      } catch {
        sessionStorage.removeItem("raha-active-checkout");
      }
    }
    if (!id || !isUuid(id)) return;
    const paymentId =
      params.get("id") || sessionStorage.getItem(`raha-payment:${id}`);
    if (paymentId && isUuid(paymentId))
      sessionStorage.setItem(`raha-payment:${id}`, paymentId);
    const token = sessionStorage.getItem(`raha-checkout:${id}`);
    setResume({ id, token });
    sessionStorage.setItem("raha-checkout-reference", id);
    window.history.replaceState({}, "", "/checkout");
    if (!token) {
      action.setError(
        t(
          "جلسة الدفع غير متاحة في هذا المتصفح. تواصل مع الدعم ولا تدفع مجددًا.",
          "This browser has no checkout credential. Contact support and do not pay again.",
          "Ödeme oturumu yok. Destekle iletişime geçin; tekrar ödeme yapmayın.",
        ),
      );
      return;
    }
    void action.run(async () => {
      received(
        paymentId && isUuid(paymentId)
          ? await api<Confirmation>(`/v1/checkout-sessions/${id}/confirm`, {
              method: "POST",
              checkoutToken: token,
              body: { paymentId },
            })
          : await api<Confirmation>(`/v1/checkout-sessions/${id}`, {
              checkoutToken: token,
            }),
      );
    });
  }, []);
  async function checkPayment() {
    const id = checkout?.id || resume?.id,
      token = checkout?.clientToken || resume?.token;
    if (!id || !token) return;
    const paymentId = sessionStorage.getItem(`raha-payment:${id}`);
    await action.run(async () =>
      received(
        paymentId && isUuid(paymentId)
          ? await api<Confirmation>(`/v1/checkout-sessions/${id}/confirm`, {
              method: "POST",
              checkoutToken: token,
              body: { paymentId },
            })
          : await api<Confirmation>(`/v1/checkout-sessions/${id}`, {
              checkoutToken: token,
            }),
      ),
    );
  }
  useEffect(() => {
    const id = checkout?.id || resume?.id,
      token = checkout?.clientToken || resume?.token;
    if (
      !id ||
      !token ||
      result?.status === "confirmed" ||
      result?.status === "manual_review" ||
      result?.status === "expired"
    )
      return;
    let cancelled = false;
    const timer = setInterval(() => {
      if (document.visibilityState !== "visible") return;
      api<Confirmation>(`/v1/checkout-sessions/${id}`, { checkoutToken: token })
        .then((value) => {
          if (!cancelled) received(value);
        })
        .catch(() => {});
    }, 5000);
    return () => {
      cancelled = true;
      clearInterval(timer);
    };
  }, [checkout, resume, result?.status]);
  async function find(event?: FormEvent) {
    event?.preventDefault();
    await action.run(async () => {
      if (!room || !validStay(search, room.maxGuests, localDay()))
        throw new Error(
          t(
            "راجع التواريخ وعدد الضيوف وسعة الغرفة.",
            "Check dates and guest capacity.",
            "Tarihleri ve misafir kapasitesini kontrol edin.",
          ),
        );
      const fingerprint = stayFingerprint(search);
      const response = await api<Quote>(`/v1/availability?${query(search)}`);
      if (activeSearch.current !== fingerprint) return;
      setQuote(response);
      quoteFingerprint.current = fingerprint;
    });
  }
  async function begin(event: FormEvent) {
    event.preventDefault();
    await action.run(async () => {
      if (
        !accepted ||
        !quote?.available ||
        quoteFingerprint.current !== stayFingerprint(search)
      )
        throw new Error(
          t(
            "تحقق من التوفر مجددًا.",
            "Please check availability again.",
            "Müsaitliği yeniden kontrol edin.",
          ),
        );
      const fingerprint = JSON.stringify({
        search,
        guest,
        customerId: customer?.customer.id,
      });
      if (attempt.current?.fingerprint !== fingerprint)
        attempt.current = {
          fingerprint,
          holdKey: crypto.randomUUID(),
          checkoutKey: crypto.randomUUID(),
        };
      const current = attempt.current;
      if (!current.holdId)
        current.holdId = (
          await api<{ id: string }>("/v1/holds", {
            method: "POST",
            idempotencyKey: current.holdKey,
            body: {
              roomTypeId: search.roomTypeId,
              checkIn: search.checkIn,
              checkOut: search.checkOut,
              rooms: search.rooms,
              guests: search.guests,
              ...(search.discountCode?{discountCode:search.discountCode}:{}),
            },
          })
        ).id;
      const response = await api<Checkout>("/v1/checkout-sessions", {
        method: "POST",
        token: customer?.token,
        idempotencyKey: current.checkoutKey,
        body: { holdId: current.holdId, ...guest },
      });
      if (response.mode === "whatsapp") {
        response.whatsappQuote = [
          t("أرغب في متابعة عرض الحجز التالي.", "I'd like to proceed with this reservation quote.", "Bu rezervasyon teklifiyle devam etmek istiyorum."),
          `${t("المرجع", "Reference", "Referans")}: ${response.id}`,
          [hotel && name(hotel), room && name(room)].filter(Boolean).join(" · "),
          `${search.checkIn} → ${search.checkOut}`,
          `${t("الغرف / الضيوف", "Rooms / guests", "Oda / misafir")}: ${search.rooms} / ${search.guests}`,
          `${t("الإجمالي المعروض", "Quoted total", "Teklif toplamı")}: ${sar(response.amountHalalas, language)}`,
        ].join("\n");
      }
      sessionStorage.setItem(
        `raha-checkout:${response.id}`,
        response.clientToken,
      );
      sessionStorage.setItem("raha-active-checkout", JSON.stringify(response));
      setCheckout(response);
      setStep(2);
    });
  }
  const stages = [
    t("الإقامة", "Your stay", "Konaklama"),
    t("بيانات الضيف", "Guest details", "Misafir bilgileri"),
    whatsapp ? t("واتساب", "WhatsApp", "WhatsApp") : t("الدفع", "Payment", "Ödeme"),
  ];
  const FlowHeading = checkoutPage ? "h1" : "h2";
  if (
    checkoutPage &&
    !search.hotelId &&
    !checkout &&
    !resume &&
    !new URLSearchParams(location.search).has("checkout") &&
    !sessionStorage.getItem("raha-checkout-reference")
  )
    return (
      <div className="portal-root">
        <CustomerHeader />
        <main className="mx-auto max-w-3xl px-4 py-12">
          <Empty
            title={t(
              "اختر إقامتك أولاً",
              "Choose your stay first",
              "Önce konaklamanızı seçin",
            )}
            action={
              <a className="portal-button portal-button-primary" href="/book">
                {t("عرض الفنادق", "Explore hotels", "Otelleri keşfedin")}
              </a>
            }
          />
        </main>
      </div>
    );
  return (
    <div className="portal-root">
      <CustomerHeader />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
        {!checkoutPage && (
          <>
            <a
              className="portal-button portal-button-secondary mb-6 rounded-full shadow-sm"
              href="/book"
            >
              <ArrowLeft
                size={18}
                className="rtl:rotate-180"
                aria-hidden="true"
              />
              {t("جميع الفنادق", "All hotels", "Tüm oteller")}
            </a>
            <h1 className="mb-3 text-3xl font-extrabold leading-[1.6] sm:text-5xl">
              {hotel
                ? name(hotel)
                : content
                  ? name(content)
                  : t("تفاصيل الفندق", "Hotel details", "Otel ayrıntıları")}
            </h1>
            <p className="mb-6 flex items-center gap-2 text-sm text-olive">
              <MapPin size={17} />
              {cityLabel(hotel || content,t)}
            </p>
            <HotelGallery content={content} />
            {content && (
              <Panel
                title={t("عن الفندق", "About the hotel", "Otel hakkında")}
                className="mb-8"
              >
                <p className="text-sm leading-8 text-coffee/65">
                  {t(...content.description)}
                </p>
                <ul className="mt-5 flex flex-wrap gap-2">
                  {content.amenities.map((a) => (
                    <li
                      key={a[1]}
                      className="rounded-xl bg-fawn-soft px-4 py-3 text-sm"
                    >
                      {t(...a)}
                    </li>
                  ))}
                </ul>
              </Panel>
            )}
            {!content && !hotel && !catalog.loading && (
              <Alert>
                {t(
                  "لم يتم العثور على هذا الفندق.",
                  "This hotel was not found.",
                  "Bu otel bulunamadı.",
                )}
              </Alert>
            )}
          </>
        )}
        <div className="mb-10 grid gap-6 lg:grid-cols-[1fr_auto]">
          <div>
            <p className="eyebrow">
              {t(
                "إقامة مريحة، من البداية",
                "A thoughtful stay, from the start",
                "İlk adımdan itibaren konfor",
              )}
            </p>
            <FlowHeading className="text-3xl font-extrabold leading-[1.5] sm:text-4xl">
              {checkoutPage
                ? t(
                    "أكمل حجزك.",
                    "Complete your reservation.",
                    "Rezervasyonunuzu tamamlayın.",
                  )
                : t(
                    "اختر غرفتك وتواريخ إقامتك.",
                    "Choose your room and dates.",
                    "Odanızı ve tarihlerinizi seçin.",
                  )}
            </FlowHeading>
            <p className="mt-3 max-w-xl text-sm leading-8 text-coffee/60">
              {t(
                "اختر فندقك وتحقق من التوفر المباشر. احجز كضيف، أو سجل الدخول لحفظ حجوزاتك.",
                "Find live availability and reserve your stay. Book as a guest, or sign in to keep your bookings together.",
                "Müsait odaları bulun. Misafir olarak rezervasyon yapın veya giriş yapın.",
              )}
            </p>
          </div>
        </div>
        <Alert>{action.error || catalog.error || config.error}</Alert>
        {result?.status === "confirmed" && result.bookingId ? (
          <Panel className="mx-auto max-w-3xl">
            <AccountInvitation
              bookingId={result.bookingId}
              enabled={!customer}
            />
            <div className="grid justify-items-center gap-5 py-6 text-center">
              <span className="grid h-20 w-20 place-items-center rounded-full bg-emerald-50 text-emerald-700">
                <CheckCircle2 size={42} />
              </span>
              <p className="eyebrow mb-0">
                {t(
                  "ننتظر وصولك",
                  "We look forward to welcoming you",
                  "Sizi bekliyoruz",
                )}
              </p>
              <h2 className="text-3xl font-extrabold">
                {t(
                  "تم تأكيد حجزك",
                  "Your booking is confirmed",
                  "Rezervasyonunuz onaylandı",
                )}
              </h2>
              <Status value="confirmed" />
              <p
                className="break-all rounded-xl bg-porcelain p-4 font-mono text-sm"
                dir="ltr"
              >
                {result.bookingId}
              </p>
              <p className="max-w-lg text-sm leading-8 text-coffee/60">
                {t(
                  "احتفظ برقم الحجز. بعد الدفع، لأي تعديل أو إلغاء يرجى التواصل مع الإدارة.",
                  "Keep your booking reference. Contact support for any changes after payment.",
                  "Rezervasyon numaranızı saklayın. Ödeme sonrası değişiklik için desteğe başvurun.",
                )}
              </p>
              {result.accessRecoveryRequired && (
                <Alert>
                  {t(
                    "حجزك مؤكد. استعد الوصول عبر بريد الحجز من صفحة حجوزاتي والدعم لعرض التفاصيل.",
                    "Your booking is confirmed. Recover access using your booking email on My bookings & support to view its details.",
                    "Rezervasyonunuz onaylandı. Ayrıntılar için Rezervasyonlarım sayfasından rezervasyon e-postanızla erişimi kurtarın.",
                  )}
                </Alert>
              )}
              <a
                className="portal-button portal-button-primary"
                href={`/account?booking=${result.bookingId}`}
              >
                {t(
                  "عرض الحجز ومراسلة الدعم",
                  "View booking & contact support",
                  "Rezervasyonu görüntüle",
                )}
              </a>
              <a className="portal-link" href="/book" onClick={clearCheckout}>
                {t("حجز إقامة أخرى", "Book another stay", "Yeni rezervasyon")}
              </a>
            </div>
          </Panel>
        ) : result?.status === "manual_review" ? (
          <Panel
            title={t(
              "الدفع قيد مراجعة الإدارة",
              "Payment requires admin review",
              "Ödeme inceleniyor",
            )}
          >
            <Alert>
              {t(
                "هذا ليس تأكيدًا للإقامة. لا تعاود الدفع. تواصل مع الإدارة مع رقم جلسة الدفع.",
                "This is not a confirmed stay. Do not pay again. Contact support with the checkout reference.",
                "Bu onaylanmış bir rezervasyon değildir. Tekrar ödeme yapmayın.",
              )}
            </Alert>
            <p className="mb-5 break-all font-mono text-sm" dir="ltr">
              {checkout?.id || resume?.id}
            </p>
            <a
              className="portal-button portal-button-primary"
              href={whatsappUrl(directMessage(language))}
              target="_blank"
              rel="noreferrer"
            >
              <Headphones size={18} />
              {t("تواصل مع الدعم", "Contact support", "Destek")}
            </a>
          </Panel>
        ) : result?.status === "expired" ? (
          <Panel
            title={t(
              "انتهت مهلة الحجز",
              "Checkout expired",
              "Rezervasyon süresi doldu",
            )}
          >
            <Alert>
              {t(
                "انتهت صلاحية جلسة الحجز. إذا دفعت، تواصل مع الدعم قبل أي محاولة جديدة.",
                "This session expired. If you paid, contact support before another attempt.",
                "Oturum süresi doldu. Ödeme yaptıysanız önce destekle iletişime geçin.",
              )}
            </Alert>
            <p className="mb-5 break-all font-mono text-sm" dir="ltr">
              {checkout?.id || resume?.id}
            </p>
            <div className="flex flex-wrap gap-3">
              {(checkout?.clientToken || resume?.token) && (
                <Button busy={action.busy} onClick={() => void checkPayment()}>
                  {t(
                    "تحقق من حالة الدفع",
                    "Check payment status",
                    "Ödeme durumunu kontrol et",
                  )}
                </Button>
              )}
              <a
                className="portal-button portal-button-secondary"
                href={whatsappUrl(directMessage(language))}
                target="_blank"
                rel="noreferrer"
              >
                <Headphones size={18} />
                {t("تواصل مع الدعم", "Contact support", "Destek")}
              </a>
              <Button
                variant="secondary"
                disabled={action.busy}
                onClick={() => {
                  clearCheckout();
                  setCheckout(null);
                  setResult(null);
                  setQuote(null);
                  attempt.current = null;
                  location.assign("/book");
                }}
              >
                {t(
                  "بحث جديد بعد التحقق",
                  "New search after checking",
                  "Kontrolden sonra yeni arama",
                )}
              </Button>
            </div>
          </Panel>
        ) : checkout?.mode === "whatsapp" ? (
          <Panel className="mx-auto max-w-3xl" title={t("تم حفظ طلب الحجز", "Reservation request saved", "Rezervasyon talebi kaydedildi")}>
            <p className="mb-4 leading-8">
              {t("أرسل العرض عبر واتساب للاتفاق على الدفع والتأكيد. الغرفة خاضعة للتوفر حتى يؤكد فريقنا الحجز.",
                "Send your quote on WhatsApp to arrange payment and confirmation. The room is subject to availability until our team confirms.",
                "Ödeme ve onay için teklifinizi WhatsApp üzerinden gönderin. Ekibimiz onaylayana kadar oda müsaitliğe tabidir.")}
            </p>
            <p className="mb-5 break-all rounded-xl bg-porcelain p-4 font-mono text-sm" dir="ltr">{checkout.id}</p>
            <div className="flex flex-wrap gap-3">
              {checkout.whatsappNumber && checkout.whatsappQuote && (
                <a className="portal-button portal-button-primary" target="_blank" rel="noreferrer"
                  href={`https://wa.me/${checkout.whatsappNumber.replace(/^\+/, "")}?text=${encodeURIComponent(checkout.whatsappQuote)}`}>
                  <SiWhatsapp size={18} /> {t("إرسال العرض عبر واتساب", "Send quote on WhatsApp", "Teklifi WhatsApp'tan gönder")}
                </a>
              )}
              <Button variant="secondary" busy={action.busy} onClick={() => void checkPayment()}>
                {t("تحقق من حالة الحجز", "Check reservation status", "Rezervasyon durumunu kontrol et")}
              </Button>
              <a className="portal-link" href="/book" onClick={clearCheckout}>{t("بحث جديد", "Start a new search", "Yeni arama")}</a>
            </div>
          </Panel>
        ) : resume ? (
          <Panel
            title={t(
              "تحقق من دفعك السابق",
              "Verify your previous payment",
              "Önceki ödemenizi doğrulayın",
            )}
          >
            <Alert>
              {t(
                "لا تبدأ دفعة أخرى قبل التحقق من حالة الدفع. إذا لم تتمكن من التحقق، تواصل مع الدعم برقم الجلسة.",
                "Do not start another payment before verifying this one. If verification is unavailable, contact support with this reference.",
                "Önceki ödeme doğrulanmadan tekrar ödeme yapmayın. Destekle iletişime geçin.",
              )}
            </Alert>
            <p className="mb-5 break-all font-mono text-sm" dir="ltr">
              {resume.id}
            </p>
            <div className="flex flex-wrap gap-3">
              {resume.token && (
                <Button busy={action.busy} onClick={() => void checkPayment()}>
                  {t(
                    "تحقق من حالة الدفع",
                    "Check payment status",
                    "Ödeme durumunu kontrol et",
                  )}
                </Button>
              )}
              <a
                className="portal-button portal-button-secondary"
                href={whatsappUrl(directMessage(language))}
                target="_blank"
                rel="noreferrer"
              >
                {t("تواصل مع الدعم", "Contact support", "Destek")}
              </a>
            </div>
          </Panel>
        ) : (
          <>
            <ol
              className="mb-8 grid grid-cols-3 gap-2"
              aria-label={t(
                "مراحل الحجز",
                "Booking steps",
                "Rezervasyon adımları",
              )}
            >
              {stages.map((title, index) => (
                <li
                  key={title}
                  aria-current={step === index ? "step" : undefined}
                  className={`flex items-center gap-2 rounded-2xl px-3 py-4 text-xs font-bold sm:gap-3 sm:px-5 sm:text-sm ${step === index ? "bg-teal text-white" : "bg-fawn-soft/60 text-olive"}`}
                >
                  <span
                    className={`grid h-7 w-7 shrink-0 place-items-center rounded-full ${step === index ? "bg-white/15" : "bg-paper"}`}
                  >
                    {step > index ? <Check size={14} /> : index + 1}
                  </span>
                  {title}
                </li>
              ))}
            </ol>
            <div className="grid items-start gap-6 lg:grid-cols-[1.5fr_1fr]">
              <div className="grid gap-5">
                {step === 0 && (
                  <Panel
                    title={t(
                      "أين ستكون إقامتك؟",
                      "Where will you stay?",
                      "Nerede konaklayacaksınız?",
                    )}
                    subtitle={t(
                      "أسعار وتوفر من الفندق، دون افتراضات.",
                      "Real availability and rates, supplied by the hotel.",
                      "Otel tarafından sağlanan güncel fiyatlar.",
                    )}
                  >
                    {catalog.loading ? (
                      <Loading />
                    ) : catalog.error ? (
                      <Button variant="secondary" onClick={catalog.refresh}>
                        {t("إعادة المحاولة", "Try again", "Tekrar dene")}
                      </Button>
                    ) : (
                      <form onSubmit={find} className="grid gap-5">
                        {!hotel?.roomTypes?.length && (
                          <p
                            role="status"
                            className="rounded-2xl border border-fawn bg-fawn-soft/60 p-4 text-sm leading-7 text-olive"
                          >
                            {t(
                              "اختر تواريخك وعدد الضيوف. ستظهر أنواع الغرف والأسعار هنا بمجرد أن تضيفها الإدارة؛ لا يمكن متابعة الدفع قبل توفرها.",
                              "Choose your dates and guest count. Admin-published room types and rates will appear here; checkout stays disabled until they are available.",
                              "Tarih ve misafir sayısını seçin. Yönetimin eklediği oda türleri ve fiyatlar burada görünür; hazır olana kadar ödeme kapalıdır.",
                            )}
                          </p>
                        )}
                        <Field label={t("نوع الغرفة", "Room type", "Oda tipi")}>
                          <select
                            required
                            className={field}
                            disabled={!hotel?.roomTypes?.length}
                            value={search.roomTypeId}
                            onChange={(e) =>
                              update("roomTypeId", e.target.value)
                            }
                          >
                            <option value="">
                              {!hotel?.roomTypes?.length
                                ? t(
                                    "بانتظار أنواع الغرف من الإدارة",
                                    "Awaiting admin room options",
                                    "Yönetimin oda seçenekleri bekleniyor",
                                  )
                                : t(
                                    "اختر نوع الغرفة",
                                    "Choose a room",
                                    "Oda seçin",
                                  )}
                            </option>
                            {hotel?.roomTypes?.map((r) => (
                              <option key={r.id} value={r.id}>
                                {name(r)} · {r.maxGuests}{" "}
                                {t(
                                  "ضيوف لكل غرفة",
                                  "guests per room",
                                  "misafir / oda",
                                )}
                              </option>
                            ))}
                          </select>
                        </Field>
                        {!!room?.photos?.length&&hotel&&<section><h3 className="mb-3 font-bold">{name(room)}</h3><HotelGallery content={{...hotel,...resolveHotelContent(hotel),photos:room.photos}}/><p className="text-xs text-coffee/60">{t('صور توضيحية لنوع الغرفة المختار.','Illustrative photographs of the selected room type.','Seçilen oda tipinin örnek fotoğrafları.')}</p></section>}
                        <div className="grid gap-4 sm:grid-cols-2">
                          <Field label={t("تاريخ الوصول", "Check-in", "Giriş")}>
                            <input
                              className={field}
                              type="date"
                              required
                              min={localDay()}
                              value={search.checkIn}
                              onChange={(e) =>
                                update("checkIn", e.target.value)
                              }
                            />
                          </Field>
                          <Field
                            label={t("تاريخ المغادرة", "Check-out", "Çıkış")}
                          >
                            <input
                              className={field}
                              type="date"
                              required
                              min={search.checkIn}
                              value={search.checkOut}
                              onChange={(e) =>
                                update("checkOut", e.target.value)
                              }
                            />
                          </Field>
                        </div>
                        <div className="grid grid-cols-2 gap-4">
                          <Field label={t("عدد الغرف", "Rooms", "Oda")}>
                            <input
                              className={field}
                              type="number"
                              required
                              min={1}
                              max={10}
                              value={search.rooms}
                              onChange={(e) =>
                                update("rooms", Number(e.target.value))
                              }
                            />
                          </Field>
                          <Field label={t("عدد الضيوف", "Guests", "Misafir")}>
                            <input
                              className={field}
                              type="number"
                              required
                              min={1}
                              max={Math.min(
                                50,
                                (room?.maxGuests || 50) * search.rooms,
                              )}
                              value={search.guests}
                              onChange={(e) =>
                                update("guests", Number(e.target.value))
                              }
                            />
                          </Field>
                        </div>
                        <Field label={t('رمز الخصم (اختياري)','Discount code (optional)','İndirim kodu (isteğe bağlı)')} hint={t('يُحسب الخصم عند التحقق من التوفر. رمز واحد لكل حجز.','Discount is checked with availability. One code per booking.','İndirim müsaitlikle kontrol edilir. Rezervasyon başına bir kod.')}>
                          <input className={field} dir="ltr" maxLength={32} value={search.discountCode||''} onChange={e=>update('discountCode',e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g,''))}/>
                        </Field>
                        <Button
                          type="submit"
                          busy={action.busy}
                          disabled={!room}
                        >
                          <CalendarDays size={18} />
                          {t(
                            "تحقق من التوفر",
                            "Check availability",
                            "Müsaitliği kontrol et",
                          )}
                        </Button>
                      </form>
                    )}
                    {quote && (
                      <div className="mt-6 border-t border-coffee/10 pt-6">
                        {quote.available ? (
                          <>
                            {!!quote.discountHalalas && <p className="mb-3 text-sm text-teal">{t('قبل الخصم','Before discount','İndirim öncesi')}: {sar(quote.subtotalHalalas||0,language)} · {quote.discountCode} −{sar(quote.discountHalalas,language)}</p>}
                            <div className="mb-4 flex flex-wrap items-center justify-between gap-3">
                              <Status value="available" />
                              <strong className="text-2xl text-teal">
                                {sar(quote.totalHalalas || 0, language)}
                              </strong>
                            </div>
                            {config.data?.mode === "unconfigured" ? (
                              <Alert>
                                {t(
                                  "الدفع الإلكتروني غير مُفعّل بعد. تواصل مع فريق الحجز عبر واتساب.",
                                  "Online payment is not configured yet. Contact our booking team on WhatsApp.",
                                  "Online ödeme henüz hazır değil. WhatsApp üzerinden iletişime geçin.",
                                )}
                              </Alert>
                            ) : (
                              <Button
                                disabled={!config.data}
                                onClick={() => {
                                  sessionStorage.setItem(
                                    "raha-stay-selection",
                                    JSON.stringify(search),
                                  );
                                  location.assign("/checkout");
                                }}
                              >
                                {t(
                                  "متابعة إلى بيانات الضيف",
                                  "Continue to guest details",
                                  "Misafir bilgilerine devam",
                                )}
                                <ArrowRight
                                  size={17}
                                  className="rtl:rotate-180"
                                />
                              </Button>
                            )}
                          </>
                        ) : (
                          <Empty
                            title={t(
                              "لا توجد غرف متاحة",
                              "No availability for these dates",
                              "Bu tarihlerde müsait oda yok",
                            )}
                            body={t(
                              "جرّب تواريخ أخرى أو نوع غرفة مختلفًا.",
                              "Try different dates or another room type.",
                              "Farklı tarih veya oda deneyin.",
                            )}
                          />
                        )}
                      </div>
                    )}
                  </Panel>
                )}
                {step === 1 && (
                  <Panel
                    title={t(
                      "لنتعرف عليك",
                      "A few details about you",
                      "Misafir bilgileri",
                    )}
                    subtitle={
                      customer
                        ? customer.customer.email
                        : t(
                            "لا تحتاج إلى حساب لإتمام حجزك.",
                            "You don’t need an account to book.",
                            "Rezervasyon için hesap gerekmez.",
                          )
                    }
                  >
                    <Field label={t('رمز الخصم (اختياري)','Discount code (optional)','İndirim kodu (isteğe bağlı)')}>
                      <input className={field} dir="ltr" maxLength={32} value={search.discountCode||''} onChange={e=>update('discountCode',e.target.value.toUpperCase().replace(/[^A-Z0-9_-]/g,''))}/>
                    </Field>
                    <Button variant="secondary" busy={action.busy} onClick={()=>void find()}>{t('تطبيق / تحديث السعر','Apply / refresh price','Uygula / fiyatı yenile')}</Button>
                    {!!quote?.discountHalalas && <p className="my-3 text-sm text-teal">{quote.discountCode}: −{sar(quote.discountHalalas,language)} · {t('الإجمالي','Total','Toplam')}: {sar(quote.totalHalalas||0,language)}</p>}
                    {!quote && (
                      <Button
                        variant="secondary"
                        busy={action.busy}
                        onClick={() => void find()}
                      >
                        {t(
                          "تحقق من التوفر والسعر",
                          "Recheck availability & price",
                          "Müsaitlik ve fiyatı kontrol et",
                        )}
                      </Button>
                    )}
                    {quote && !quote.available && (
                      <Alert>
                        {t(
                          "لم تعد الغرفة متاحة. ارجع للفندق واختر تواريخ أخرى.",
                          "This room is no longer available. Return to the hotel and choose other dates.",
                          "Oda artık müsait değil. Otele dönüp başka tarihler seçin.",
                        )}
                      </Alert>
                    )}
                    {!customer && (
                      <a
                        className="portal-link mb-5"
                        href="/login?next=%2Fcheckout"
                      >
                        {t(
                          "سجّل الدخول لحفظ الحجز في حسابك (اختياري)",
                          "Sign in to save this booking to your account (optional)",
                          "Rezervasyonu hesabınıza kaydetmek için giriş yapın (isteğe bağlı)",
                        )}
                      </a>
                    )}
                    <form onSubmit={begin} className="grid gap-5">
                      <fieldset
                        disabled={action.busy}
                        className="grid min-w-0 gap-5"
                      >
                        <Field
                          label={t("الاسم الكامل", "Full name", "Ad soyad")}
                        >
                          <input
                            className={field}
                            autoComplete="name"
                            required
                            minLength={2}
                            maxLength={150}
                            value={guest.guestName}
                            onChange={(e) =>
                              setGuest((g) => ({
                                ...g,
                                guestName: e.target.value,
                              }))
                            }
                          />
                        </Field>
                        <Field
                          label={t(
                            "البريد الإلكتروني",
                            "Email address",
                            "E-posta",
                          )}
                        >
                          <input
                            className={field}
                            dir="ltr"
                            type="email"
                            autoComplete="email"
                            required
                            readOnly={!!customer}
                            maxLength={254}
                            value={guest.guestEmail}
                            onChange={(e) =>
                              setGuest((g) => ({
                                ...g,
                                guestEmail: e.target.value,
                              }))
                            }
                          />
                        </Field>
                        <Field
                          label={t("رقم الهاتف", "Phone number", "Telefon")}
                        >
                          <input
                            className={field}
                            dir="ltr"
                            type="tel"
                            autoComplete="tel"
                            required
                            minLength={7}
                            maxLength={30}
                            value={guest.guestPhone}
                            onChange={(e) =>
                              setGuest((g) => ({
                                ...g,
                                guestPhone: e.target.value,
                              }))
                            }
                          />
                        </Field>
                        <label className="flex items-start gap-3 rounded-2xl bg-fawn-soft/60 p-4 text-sm leading-8">
                          <input
                            required
                            type="checkbox"
                            checked={accepted}
                            onChange={(e) => setAccepted(e.target.checked)}
                            className="mt-2 h-5 w-5 shrink-0 accent-teal"
                          />
                          <span>
                            {whatsapp ? t(
                              "أفهم أنني أرسل طلب حجز وسأرتب الدفع عبر واتساب. يخضع الحجز للتوفر حتى تأكيده.",
                              "I am requesting a reservation and will arrange payment on WhatsApp. The stay is subject to availability until confirmed.",
                              "Rezervasyon talebi gönderiyorum ve ödemeyi WhatsApp üzerinden düzenleyeceğim. Konaklama onaya kadar müsaitliğe tabidir.",
                            ) : t(
                              "أفهم أنني أدفع قيمة الإقامة كاملة، وبعد الدفع لا يمكن الإلغاء ذاتيًا، بل يجب التواصل مع الإدارة.",
                              "I understand that I pay the full stay amount. After payment, cancellation is not self-service; I must contact support.",
                              "Konaklamanın tamamını öderim. Ödeme sonrası iptal için destekle iletişime geçmeliyim.",
                            )}
                          </span>
                        </label>
                        <Button
                          type="submit"
                          busy={action.busy}
                          disabled={
                            !accepted ||
                            !quote?.available ||
                            quoteFingerprint.current !==
                              stayFingerprint(search) ||
                            !config.data ||
                            config.data.mode === "unconfigured"
                          }
                        >
                          {whatsapp ? t("حفظ عرض الحجز", "Save reservation quote", "Rezervasyon teklifini kaydet") : t(
                            "متابعة إلى الدفع",
                            "Continue to payment",
                            "Ödemeye devam et",
                          )}
                          <ArrowRight size={17} className="rtl:rotate-180" />
                        </Button>
                        <Button
                          variant="secondary"
                          disabled={action.busy}
                          onClick={() =>
                            location.assign(
                              hotel ? hotelHref(hotel.slug) : "/book",
                            )
                          }
                        >
                          {t(
                            "العودة للإقامة",
                            "Back to your stay",
                            "Konaklamaya dön",
                          )}
                        </Button>
                      </fieldset>
                    </form>
                  </Panel>
                )}
                {step === 2 && checkout && !whatsapp && (
                  <PaymentPanel
                    checkout={checkout}
                    onResult={received}
                    onCheck={() => void checkPayment()}
                    checking={action.busy}
                  />
                )}
                {result?.status === "pending" && (
                  <Alert>
                    {t(
                      "لم يُؤكد الدفع بعد. لا تعاود الدفع إذا تم خصم المبلغ.",
                      "Payment is not confirmed yet. Do not pay again if you were charged.",
                      "Ödeme henüz doğrulanmadı. Ücret alındıysa tekrar ödemeyin.",
                    )}
                  </Alert>
                )}
              </div>
              <aside className="grid gap-5 lg:sticky lg:top-6">
                <Panel
                  title={t(
                    "ملخص إقامتك",
                    "Your stay at a glance",
                    "Konaklama özeti",
                  )}
                >
                  <div className="mb-5 flex h-16 w-16 items-center justify-center rounded-2xl bg-fawn-soft text-olive">
                    <BedDouble size={28} />
                  </div>
                  <h3 className="text-xl font-extrabold leading-8">
                    {displayHotel
                      ? name(displayHotel)
                      : t(
                          "اختر إقامة تناسبك",
                          "A stay that suits you",
                          "Size uygun bir konaklama",
                        )}
                  </h3>
                  <p className="mt-2 flex items-center gap-2 text-sm text-coffee/60">
                    <MapPin size={16} />
                    {displayHotel ? cityLabel(displayHotel,t) : t(
                            "مكة والمدينة",
                            "Makkah & Madinah",
                            "Mekke ve Medine",
                          )}
                  </p>
                  <dl className="mt-6 grid gap-4 border-y border-coffee/10 py-5 text-sm">
                    <div className="flex justify-between gap-3">
                      <dt>{t("الغرفة", "Room", "Oda")}</dt>
                      <dd className="text-end font-bold">
                        {room ? name(room) : "—"}
                      </dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt>{t("الوصول", "Check-in", "Giriş")}</dt>
                      <dd dir="ltr">{search.checkIn}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt>{t("المغادرة", "Check-out", "Çıkış")}</dt>
                      <dd dir="ltr">{search.checkOut}</dd>
                    </div>
                    <div className="flex justify-between gap-3">
                      <dt>
                        {t("الغرف / الضيوف", "Rooms / guests", "Oda / misafir")}
                      </dt>
                      <dd>
                        {search.rooms} / {search.guests}
                      </dd>
                    </div>
                  </dl>
                  <div className="mt-5 flex flex-wrap justify-between gap-2">
                    <span className="text-sm">
                      {t("إجمالي الإقامة", "Stay total", "Toplam")}
                    </span>
                    <strong className="text-xl text-teal">
                      {checkout
                        ? sar(checkout.amountHalalas, language)
                        : quote?.available
                          ? sar(quote.totalHalalas || 0, language)
                          : "—"}
                    </strong>
                  </div>
                </Panel>
                <div className="flex items-start gap-3 rounded-3xl bg-teal p-5 text-white">
                  <ShieldCheck size={24} className="mt-1 shrink-0 text-fawn" />
                  <p className="text-sm leading-8">
                    {whatsapp ? t("أسعار من الإدارة. فريقنا يتابع التأكيد عبر واتساب.", "Admin-managed rates. Our team follows up on WhatsApp.", "Güncel fiyatlar. Ekibimiz WhatsApp üzerinden yardımcı olur.") : t(
                      "أسعار من الإدارة. دفع آمن. دعم بشري عندما تحتاجه.",
                      "Admin-managed rates. Secure checkout. A real team when you need support.",
                      "Güncel fiyatlar. Güvenli ödeme. İhtiyacınız olduğunda gerçek destek.",
                    )}
                  </p>
                </div>
              </aside>
            </div>
          </>
        )}
      </main>
    </div>
  );
}
