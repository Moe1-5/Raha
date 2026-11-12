import { useEffect, useState, type FormEvent } from "react";
import { BedDouble, KeyRound, LogOut, ShieldCheck } from "lucide-react";
import { loginHref } from "../shared/auth-routing";
import { api, isUuid, sar, type Booking, type Pagination } from "../api";
import { PortalLocale, useLocale } from "../shared/Locale";
import { readCustomer, type CustomerSession } from "../shared/customer-session";
import { useAction, useResource } from "../shared/hooks";
import {
  Alert,
  Button,
  CustomerHeader,
  Empty,
  Field,
  Loading,
  PageTitle,
  Pager,
  Panel,
  Refresh,
  Status,
  field,
} from "../shared/ui";
import { SupportConversation } from "./SupportConversation";
import { ProfilePanel } from './ProfilePanel';
import { CancellationPanel } from './CancellationPanel';
import { RefundHistory } from './RefundHistory';
type BookingList = { bookings: Booking[]; pagination: Pagination };
export function AccountPage() {
  return (
    <PortalLocale>
      <Account />
    </PortalLocale>
  );
}
function Account() {
  const { t, language } = useLocale(),
    action = useAction();
  const [session, setSession] = useState<CustomerSession | null>(readCustomer);
  const [bookingId, setBookingId] = useState(
      () => new URLSearchParams(location.search).get("booking") || "",
    ),
    [selected, setSelected] = useState(""),
    [credential, setCredential] = useState(""),
    [recoveryId, setRecoveryId] = useState(""),
    [recoveryEmail, setRecoveryEmail] = useState(""),
    [recoveryCode, setRecoveryCode] = useState(""),
    [offset, setOffset] = useState(0);
  const bookings = useResource<BookingList>(
    session ? `/v1/customer/bookings?limit=20&offset=${offset}` : null,
    session?.token,
  );
  const detail = useResource<Booking>(
    selected && credential ? `/v1/bookings/${selected}` : null,
    credential,
  );
  useEffect(() => {
    if (!session) return;
    const expired = (event: Event) => {
      if ((event as CustomEvent).detail === session.token) {
        sessionStorage.removeItem("raha-customer-session");
        setSession(null);
        action.setError(
          t(
            "انتهت الجلسة. سجل الدخول مجددًا.",
            "Your session expired. Please sign in again.",
            "Oturumunuz sona erdi.",
          ),
        );
      }
    };
    window.addEventListener("raha-session-expired", expired);
    const timer = setTimeout(
      () => {
        sessionStorage.removeItem("raha-customer-session");
        setSession(null);
      },
      Math.max(0, session.expiresAt - Date.now()),
    );
    api("/v1/customer/me", { token: session.token }).catch((e) =>
      action.setError(e.message),
    );
    return () => {
      window.removeEventListener("raha-session-expired", expired);
      clearTimeout(timer);
    };
  }, [session]);
  useEffect(() => {
    if (isUuid(bookingId)) {
      const token = sessionStorage.getItem(`raha-booking:${bookingId}`);
      if (token) {
        setSelected(bookingId);
        setCredential(token);
      }
    }
  }, []);

  // The invitation expresses the guest's intent. The server still requires BOTH
  // the verified customer session and private guest token, with matching email.
  useEffect(() => {
    if (
      !session ||
      !isUuid(bookingId) ||
      new URLSearchParams(location.search).get("claim") !== "1"
    )
      return;
    const bookingToken = sessionStorage.getItem(`raha-booking:${bookingId}`);
    if (!bookingToken) return; // Another device must recover access, never claim by reference alone.
    const controller = new AbortController();
    api(`/v1/customer/bookings/${bookingId}/claim`, {
      method: "POST",
      token: session.token,
      bookingToken,
      signal: controller.signal,
    })
      .then(() => {
        if (controller.signal.aborted) return;
        setSelected(bookingId);
        setCredential(session.token);
        bookings.refresh();
        action.setNotice(
          t(
            "تم ربط الحجز بحسابك.",
            "Booking linked to your account.",
            "Rezervasyon hesabınıza bağlandı.",
          ),
        );
        const url = new URL(location.href);
        url.searchParams.delete("claim");
        history.replaceState(null, "", url.pathname + url.search);
      })
      .catch((error) => {
        if (!controller.signal.aborted) action.setError(error.message);
      });
    return () => controller.abort();
  }, [session, bookingId]);

  async function logout(allSessions = false) {
    await action.run(async () => {
      try {
        if (session)
          await api("/v1/customer/logout", {
            method: "POST",
            token: session.token,
            body: { allSessions },
          });
      } finally {
        // Always remove this tab's session, even when server revocation is unavailable.
        sessionStorage.removeItem("raha-customer-session");
        setSession(null);
        setSelected("");
        setCredential("");
      }
    });
  }
  async function lookup(event: FormEvent) {
    event.preventDefault();
    await action.run(async () => {
      if (!isUuid(bookingId))
        throw new Error(
          t(
            "أدخل رقم حجز صحيحًا.",
            "Enter a valid booking reference.",
            "Geçerli rezervasyon numarası girin.",
          ),
        );
      const token =
        sessionStorage.getItem(`raha-booking:${bookingId}`) || session?.token;
      if (!token)
        throw new Error(
          t(
            "استعد الوصول إلى الحجز عبر البريد الإلكتروني أدناه.",
            "Recover access by email below.",
            "E-posta ile erişimi kurtarın.",
          ),
        );
      await api(`/v1/bookings/${bookingId}`, { token });
      setCredential(token);
      setSelected(bookingId);
    });
  }
  async function recover(event: FormEvent) {
    event.preventDefault();
    await action.run(
      async () => {
        if (!isUuid(bookingId))
          throw new Error(
            t(
              "أدخل رقم الحجز أولاً.",
              "Enter your booking reference first.",
              "Önce rezervasyon numarasını girin.",
            ),
          );
        if (!recoveryId) {
          const result = await api<{ recoveryId: string }>(
            "/v1/booking-access/requests",
            { method: "POST", body: { bookingId, email: recoveryEmail } },
          );
          setRecoveryId(result.recoveryId);
        } else {
          const result = await api<{ bookingId: string; accessToken: string }>(
            "/v1/booking-access/verify",
            { method: "POST", body: { recoveryId, code: recoveryCode } },
          );
          sessionStorage.setItem(
            `raha-booking:${result.bookingId}`,
            result.accessToken,
          );
          setCredential(result.accessToken);
          setSelected(result.bookingId);
          setRecoveryId("");
          setRecoveryCode("");
        }
      },
      t(
        "تم تحديث طلب الوصول.",
        "Access request updated.",
        "Erişim talebi güncellendi.",
      ),
    );
  }
  async function claim() {
    await action.run(
      async () => {
        if (!session || !selected) return;
        const bookingToken = sessionStorage.getItem(`raha-booking:${selected}`);
        if (!bookingToken)
          throw new Error(
            t(
              "استعد رمز الحجز الخاص أولاً.",
              "Recover the private guest booking credential first.",
              "Önce misafir rezervasyonuna erişimi kurtarın.",
            ),
          );
        await api(`/v1/customer/bookings/${selected}/claim`, {
          method: "POST",
          token: session.token,
          bookingToken,
        });
        setCredential(session.token);
        bookings.refresh();
      },
      t(
        "تم ربط الحجز بحسابك.",
        "Booking linked to your account.",
        "Rezervasyon hesabınıza bağlandı.",
      ),
    );
  }
  return (
    <div className="portal-root">
      <CustomerHeader />
      <main className="mx-auto max-w-7xl px-4 py-8 sm:px-6 sm:py-12">
        <PageTitle
          eyebrow={t(
            "كل تفاصيل رحلتك، في مكان واحد",
            "Your journey, all in one place",
            "Yolculuğunuz tek yerde",
          )}
          title={t(
            "حجوزاتك، بكل راحة.",
            "Your bookings, at ease.",
            "Rezervasyonlarınız, kolayca.",
          )}
          body={t(
            "عرض الإقامة ومراسلة الدعم. الحساب اختياري، والحجز كضيف متاح دائمًا.",
            "View your stay and talk to support. An account is optional; guest booking is always available.",
            "Konaklamanızı görüntüleyin ve destekle konuşun. Hesap isteğe bağlıdır.",
          )}
        />
        <Alert>{action.error}</Alert>
        <Alert success>{action.notice}</Alert>
        <div className="grid items-start gap-6 lg:grid-cols-[.8fr_1.2fr]">
          <div className="grid gap-6">
            <Panel
              title={
                session
                  ? t("حسابك", "Your account", "Hesabınız")
                  : t(
                      "الدخول بالبريد الإلكتروني",
                      "Sign in by email",
                      "E-posta ile giriş",
                    )
              }
              action={<ShieldCheck className="text-olive" />}
            >
              {session ? (
                <>
                  <p className="mb-5 break-all text-sm" dir="ltr">
                    {session.customer.email}
                  </p>
                  <div className="flex flex-wrap gap-2">
                    <Button
                      variant="secondary"
                      busy={action.busy}
                      onClick={() => void logout()}
                    >
                      <LogOut size={16} />
                      {t("تسجيل الخروج", "Sign out", "Çıkış")}
                    </Button>
                    <Button
                      variant="secondary"
                      busy={action.busy}
                      onClick={() => void logout(true)}
                    >
                      {t(
                        "الخروج من كل الأجهزة",
                        "Sign out everywhere",
                        "Tüm cihazlardan çıkış",
                      )}
                    </Button>
                  </div>
                </>
              ) : (
                <div className="grid gap-4">
                  <p className="text-sm leading-8 text-coffee/60">
                    {t(
                      "تسجيل الدخول وإنشاء الحساب عبر صفحة الوصول المشتركة. يمكنك أيضًا عرض حجزك كضيف أدناه.",
                      "Sign in or register using the shared access page. You can still view your guest booking below.",
                      "Ortak erişim sayfasından giriş yapın veya hesap oluşturun. Misafir rezervasyonunu aşağıdan görüntüleyebilirsiniz.",
                    )}
                  </p>
                  <a
                    className="portal-button portal-button-primary"
                    href={loginHref(
                      isUuid(bookingId)
                        ? `/account?booking=${bookingId}`
                        : "/account",
                    )}
                  >
                    {t("تسجيل الدخول", "Sign in", "Giriş yap")}
                  </a>
                  <a
                    className="portal-link"
                    href={loginHref(
                      isUuid(bookingId)
                        ? `/account?booking=${bookingId}`
                        : "/account",
                      true,
                    )}
                  >
                    {t(
                      "إنشاء حساب عميل",
                      "Create a customer account",
                      "Misafir hesabı oluştur",
                    )}
                  </a>
                </div>
              )}
            </Panel>
            {session && <ProfilePanel token={session.token} onPasswordChanged={() => {
              sessionStorage.removeItem('raha-customer-session'); setSession(null); setSelected(''); setCredential('');
              action.setNotice(t('تم تغيير كلمة المرور. سجل الدخول مجددًا.', 'Password changed. Please sign in again.', 'Parola değiştirildi. Lütfen yeniden giriş yapın.'));
            }} />}
            <Panel
              title={t(
                "حجزت كضيف؟",
                "Booked as a guest?",
                "Misafir olarak mı rezervasyon yaptınız?",
              )}
              subtitle={t(
                "استخدم رقم الحجز أو استعد الوصول عبر بريدك.",
                "Use your reference or recover access by email.",
                "Numaranızı kullanın veya e-posta ile erişimi kurtarın.",
              )}
            >
              <form className="grid gap-4" onSubmit={lookup}>
                <Field
                  label={t(
                    "رقم الحجز",
                    "Booking reference",
                    "Rezervasyon numarası",
                  )}
                >
                  <input
                    className={field}
                    required
                    dir="ltr"
                    value={bookingId}
                    onChange={(e) => {
                      setBookingId(e.target.value.trim());
                      setRecoveryId("");
                    }}
                    placeholder="xxxxxxxx-xxxx-xxxx-xxxx-xxxxxxxxxxxx"
                  />
                </Field>
                <Button type="submit" variant="secondary" busy={action.busy}>
                  <BedDouble size={17} />
                  {t("عرض الحجز", "View booking", "Rezervasyonu görüntüle")}
                </Button>
              </form>
              <details className="mt-6 border-t border-coffee/10 pt-5">
                <summary className="cursor-pointer text-sm font-bold text-teal">
                  {t(
                    "استعادة الوصول عبر البريد",
                    "Recover booking access",
                    "Rezervasyon erişimini kurtar",
                  )}
                </summary>
                <form onSubmit={recover} className="mt-5 grid gap-4">
                  <Field
                    label={t(
                      "البريد المستخدم للحجز",
                      "Booking email",
                      "Rezervasyon e-postası",
                    )}
                  >
                    <input
                      className={field}
                      required
                      type="email"
                      dir="ltr"
                      readOnly={!!recoveryId}
                      value={recoveryEmail}
                      onChange={(e) => setRecoveryEmail(e.target.value)}
                    />
                  </Field>
                  {recoveryId && (
                    <>
                      <p className="text-sm leading-7 text-coffee/60">
                        {t(
                          "إذا تطابقت البيانات، سيصلك رمز من 8 أرقام لمدة 15 دقيقة.",
                          "If the details match, you’ll receive an 8-digit code valid for 15 minutes.",
                          "Bilgiler eşleşirse 15 dakika geçerli kod alırsınız.",
                        )}
                      </p>
                      <Field
                        label={t(
                          "رمز الاستعادة",
                          "Recovery code",
                          "Kurtarma kodu",
                        )}
                      >
                        <input
                          className={field}
                          required
                          pattern="[0-9]{8}"
                          inputMode="numeric"
                          autoComplete="one-time-code"
                          dir="ltr"
                          value={recoveryCode}
                          onChange={(e) => setRecoveryCode(e.target.value)}
                        />
                      </Field>
                    </>
                  )}
                  <Button type="submit" busy={action.busy}>
                    <KeyRound size={17} />
                    {recoveryId
                      ? t(
                          "استعد حجزي",
                          "Recover my booking",
                          "Rezervasyonumu kurtar",
                        )
                      : t(
                          "أرسل رمز الاستعادة",
                          "Send recovery code",
                          "Kurtarma kodu gönder",
                        )}
                  </Button>
                  {recoveryId && (
                    <Button
                      variant="secondary"
                      onClick={() => {
                        setRecoveryId("");
                        setRecoveryCode("");
                      }}
                    >
                      {t("طلب رمز جديد", "Request a new code", "Yeni kod iste")}
                    </Button>
                  )}
                </form>
              </details>
            </Panel>
          </div>
          <div className="grid gap-6">
            {session && (
              <Panel
                title={t(
                  "حجوزات حسابك",
                  "Your account bookings",
                  "Hesap rezervasyonlarınız",
                )}
                action={
                  <Refresh onClick={bookings.refresh} busy={bookings.loading} />
                }
              >
                <Alert>{bookings.error}</Alert>
                {bookings.loading ? (
                  <Loading />
                ) : !bookings.data?.bookings.length ? (
                  <Empty
                    title={t(
                      "لم تُضف حجوزات بعد",
                      "No account bookings yet",
                      "Henüz rezervasyon yok",
                    )}
                    body={t(
                      "الحجوزات السابقة كضيف تحتاج ربطًا آمنًا، ولا تُعرض تلقائيًا بمجرد تطابق البريد.",
                      "Previous guest bookings need a secure claim; matching emails alone do not grant access.",
                      "Eski misafir rezervasyonları güvenli şekilde bağlanmalıdır.",
                    )}
                  />
                ) : (
                  <div className="grid gap-3">
                    {bookings.data.bookings.map((b) => (
                      <button
                        key={b.id}
                        className="rounded-2xl border border-coffee/10 p-4 text-start transition hover:border-teal"
                        onClick={() => {
                          setSelected(b.id);
                          setBookingId(b.id);
                          setCredential(session.token);
                        }}
                      >
                        <div className="flex flex-wrap justify-between gap-2">
                          <strong>{b.hotelName}</strong>
                          <Status value={b.status} />
                        </div>
                        <p className="mt-3 text-sm text-coffee/60" dir="ltr">
                          {b.checkIn} → {b.checkOut}
                        </p>
                        <p className="mt-2 text-sm font-bold text-teal">
                          {sar(b.totalHalalas || 0, language)}
                        </p>
                      </button>
                    ))}
                  </div>
                )}
                <Pager
                  offset={offset}
                  next={bookings.data?.pagination.nextOffset}
                  busy={bookings.loading}
                  onChange={setOffset}
                />
              </Panel>
            )}
            {selected ? (
              <>
                <Panel
                  title={t(
                    "تفاصيل الحجز",
                    "Booking details",
                    "Rezervasyon bilgileri",
                  )}
                  action={
                    <Refresh onClick={detail.refresh} busy={detail.loading} />
                  }
                >
                  <Alert>{detail.error}</Alert>
                  {detail.loading ? (
                    <Loading />
                  ) : (
                    detail.data && (
                      <>
                        <div className="mb-5 flex flex-wrap justify-between gap-3">
                          <h3 className="text-xl font-extrabold">
                            {detail.data.hotelName}
                          </h3>
                          <Status value={detail.data.status} />
                        </div>
                        <dl className="portal-details">
                          <dt>{t("رقم الحجز", "Reference", "Numara")}</dt>
                          <dd className="break-all font-mono text-xs" dir="ltr">
                            {detail.data.id}
                          </dd>
                          <dt>{t("الضيف", "Guest", "Misafir")}</dt>
                          <dd>{detail.data.guestName}</dd>
                          <dt>{t("الغرفة", "Room", "Oda")}</dt>
                          <dd>{detail.data.roomTypeName}</dd>
                          <dt>{t("الإقامة", "Stay", "Konaklama")}</dt>
                          <dd dir="ltr">
                            {detail.data.checkIn} → {detail.data.checkOut}
                          </dd>
                          <dt>
                            {t(
                              "الغرف / الضيوف",
                              "Rooms / guests",
                              "Oda / misafir",
                            )}
                          </dt>
                          <dd>
                            {detail.data.rooms} / {detail.data.guests}
                          </dd>
                          <dt>{t("الإجمالي", "Total", "Toplam")}</dt>
                          <dd>
                            {sar(detail.data.totalHalalas || 0, language)}
                          </dd>
                          {!!detail.data.discountHalalas&&<><dt>{t('قبل الخصم','Before discount','İndirim öncesi')}</dt><dd>{sar(detail.data.subtotalHalalas||0,language)}</dd><dt>{t('رمز الخصم','Discount code','İndirim kodu')}</dt><dd>{detail.data.discountCode} · −{sar(detail.data.discountHalalas,language)}</dd></>}
                        </dl>
                        {session && credential !== session.token && (
                          <Button
                            className="mt-5"
                            variant="secondary"
                            busy={action.busy}
                            onClick={() => void claim()}
                          >
                            {t(
                              "ربط الحجز بحسابي",
                              "Link booking to my account",
                              "Hesabıma bağla",
                            )}
                          </Button>
                        )}
                      </>
                    )
                  )}
                </Panel>
                {detail.data && (<>
                  <RefundHistory key={`refund-${selected}`} bookingId={selected} token={credential} />
                  <CancellationPanel key={selected} bookingId={selected} token={credential} status={detail.data.status}
                    onChanged={() => { detail.refresh(); bookings.refresh(); }} />
                </>)}
                {detail.data && (
                  <SupportConversation
                    bookingId={selected}
                    token={credential}
                  />
                )}
              </>
            ) : (
              <Empty
                title={t(
                  "كل شيء جاهز لرحلتك القادمة",
                  "Ready for your next stay",
                  "Bir sonraki konaklamaya hazır",
                )}
                body={t(
                  "اختر حجزًا لعرض تفاصيله، أو ابدأ البحث عن إقامة جديدة.",
                  "Select a booking to see details, or search for your next stay.",
                  "Detaylar için rezervasyon seçin veya yeni konaklama arayın.",
                )}
                action={
                  <a
                    className="portal-button portal-button-primary"
                    href="/book"
                  >
                    {t("احجز إقامتك", "Book your stay", "Rezervasyon yap")}
                  </a>
                }
              />
            )}
          </div>
        </div>
      </main>
    </div>
  );
}
