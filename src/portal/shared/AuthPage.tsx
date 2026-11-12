import { useState, type FormEvent } from "react";
import { ArrowRight, KeyRound, ShieldCheck } from "lucide-react";
import { api, type Session } from "../api";
import { PortalLocale, useLocale } from "./Locale";
import { Alert, Button, CustomerHeader, Field, Panel, field } from "./ui";
import { useAction } from "./hooks";
import { saveCustomer, type CustomerSession } from "./customer-session";
import { saveOperationsSession } from "./operations-session";
import { authDestination, loginHref } from "./auth-routing";
import { PasswordInput } from "./inputs";

type CustomerAccess = {
  token: string;
  expiresInSeconds: number;
  customer: CustomerSession["customer"];
};
type LoginResult =
  | CustomerAccess
  | Omit<Session, "expiresAt">
  | { verificationRequired: true; challengeToken: string };
export function AuthPage() {
  return (
    <PortalLocale>
      <SharedAccess />
    </PortalLocale>
  );
}
function SharedAccess() {
  const { t } = useLocale(),
    action = useAction();
  const registering = location.pathname.replace(/\/$/, "") === "/register";
  const next = new URLSearchParams(location.search).get("next");
  const [email, setEmail] = useState(""),
    [password, setPassword] = useState("");
  const [confirmation, setConfirmation] = useState(""),
    [challenge, setChallenge] = useState(""),
    [code, setCode] = useState("");
  const [fullName, setFullName] = useState(''), [phone, setPhone] = useState('');
  function finish(value: CustomerAccess | Omit<Session, "expiresAt">) {
    const expiresAt = Date.now() + (value.expiresInSeconds || 28800) * 1000;
    const role = "customer" in value ? value.customer.role : value.user.role;
    if ("customer" in value) saveCustomer({ ...value, expiresAt });
    else saveOperationsSession({ ...value, expiresAt });
    setPassword("");
    setConfirmation("");
    setCode("");
    setChallenge("");
    location.assign(authDestination(role, next));
  }
  async function submit(event: FormEvent) {
    event.preventDefault();
    await action.run(async () => {
      if (challenge) {
        if (registering)
          finish(
            await api<CustomerAccess>("/v1/customer-access/verify", {
              method: "POST",
              body: { challengeId: challenge, code },
            }),
          );
        else
          finish(
            await api<Omit<Session, "expiresAt">>("/v1/access/verify", {
              method: "POST",
              body: { challengeToken: challenge, code },
            }),
          );
      } else if (registering) {
        if (password !== confirmation)
          throw new Error(
            t(
              "كلمتا المرور غير متطابقتين.",
              "Passwords do not match.",
              "Parolalar eşleşmiyor.",
            ),
          );
        const result = await api<{ challengeId: string }>(
          "/v1/access/register",
          { method: "POST", body: { email: email.trim(), password, fullName, phone } },
        );
        setChallenge(result.challengeId);
        setPassword("");
        setConfirmation("");
      } else {
        const result = await api<LoginResult>("/v1/access/login", {
          method: "POST",
          body: { email: email.trim(), password },
        });
        setPassword("");
        if ("challengeToken" in result) setChallenge(result.challengeToken);
        else finish(result);
      }
    });
  }
  return (
    <div className="portal-root">
      <CustomerHeader />
      <main className="mx-auto grid max-w-6xl items-start gap-6 px-4 py-8 sm:px-6 sm:py-12 lg:grid-cols-2 lg:gap-10">
        <section className="portal-welcome relative order-2 min-w-0 overflow-hidden rounded-4xl bg-teal p-6 text-white sm:p-10 lg:order-1">
          <span className="mb-6 inline-flex items-center gap-2 rounded-full border border-white/20 px-4 py-2 text-xs font-bold text-fawn">
            <ShieldCheck size={16} />
            {t(
              "وصول آمن، في مكان واحد",
              "Secure access, one place",
              "Güvenli erişim, tek yerde",
            )}
          </span>
          <h1 className="text-3xl font-extrabold leading-[1.6] sm:text-4xl">
            {t(
              "أهلاً بك في رحلة الراحة.",
              "Welcome to Rihlat Al Raha.",
              "Rihlat Al Raha’ya hoş geldiniz.",
            )}
          </h1>
          <p className="mt-4 text-sm leading-8 text-white/80">
            {t(
              "سجّل الدخول إلى حسابك، وسنوجهك إلى مساحتك تلقائيًا.",
              "Sign in to your account. We’ll take you to your workspace automatically.",
              "Giriş yapın, sizi hesabınıza yönlendirelim.",
            )}
          </p>
          <a
            className="mt-6 inline-flex min-h-12 items-center gap-2 rounded-2xl border border-white/25 px-4 py-3 text-sm font-bold text-fawn"
            href="/book"
          >
            {t(
              "استكشف الفنادق واحجز كضيف",
              "Explore hotels and book as a guest",
              "Otelleri keşfedin ve misafir olarak rezervasyon yapın",
            )}
            <ArrowRight size={16} className="rtl:rotate-180" />
          </a>
        </section>
        <Panel
          className="order-1 w-full min-w-0 lg:order-2"
          title={
            registering
              ? t("إنشاء حساب", "Create an account", "Hesap oluştur")
              : t("تسجيل الدخول", "Sign in", "Giriş yap")
          }
          subtitle={
            registering
              ? t(
                  "حساب العميل يجمع حجوزاتك في مكان واحد.",
                  "A customer account keeps your bookings together.",
                  "Misafir hesabınız rezervasyonlarınızı bir arada tutar.",
                )
              : t(
                  "أدخل بيانات حسابك للمتابعة.",
                  "Enter your account details to continue.",
                  "Devam etmek için hesap bilgilerinizi girin.",
                )
          }
        >
          <Alert>{action.error}</Alert>
          <form onSubmit={submit}>
            <fieldset disabled={action.busy} className="grid min-w-0 gap-5">
              <Field label={t("البريد الإلكتروني", "Email address", "E-posta")}>
                <input
                  className={field}
                  type="email"
                  dir="ltr"
                  required
                  maxLength={254}
                  readOnly={!!challenge}
                  autoComplete="username"
                  value={email}
                  onChange={(e) => setEmail(e.target.value)}
                />
              </Field>
              {!challenge ? (
                <>
                  {registering && <>
                    <Field label={t('الاسم الكامل', 'Full name', 'Ad soyad')}><input className={field} required minLength={2} maxLength={150} autoComplete="name" value={fullName} onChange={e => setFullName(e.target.value)} /></Field>
                    <Field label={t('رقم الهاتف', 'Phone number', 'Telefon numarası')}><input className={field} required type="tel" dir="ltr" minLength={5} maxLength={40} autoComplete="tel" value={phone} onChange={e => setPhone(e.target.value)} /></Field>
                  </>}
                  <Field
                    label={t("كلمة المرور", "Password", "Parola")}
                    hint={
                      registering
                        ? t(
                            "16 حرفًا على الأقل.",
                            "At least 16 characters.",
                            "En az 16 karakter.",
                          )
                        : undefined
                    }
                  >
                    <PasswordInput
                      className={field}
                      type="password"
                      required
                      minLength={registering ? 16 : 1}
                      maxLength={200}
                      autoComplete={
                        registering ? "new-password" : "current-password"
                      }
                      value={password}
                      onChange={(e) => setPassword(e.target.value)}
                    />
                  </Field>
                  {registering && (
                    <Field
                      label={t(
                        "تأكيد كلمة المرور",
                        "Confirm password",
                        "Parolayı doğrulayın",
                      )}
                    >
                      <PasswordInput
                        className={field}
                        type="password"
                        required
                        minLength={16}
                        maxLength={200}
                        autoComplete="new-password"
                        value={confirmation}
                        onChange={(e) => setConfirmation(e.target.value)}
                      />
                    </Field>
                  )}
                </>
              ) : (
                <>
                  <Alert>
                    {registering
                      ? t(
                          "إذا كان التسجيل متاحًا، أرسلنا رمزًا إلى بريدك، صالحًا لمدة 15 دقيقة. لا تشاركه.",
                          "If registration is available, an email code was sent, valid for 15 minutes. Keep it private.",
                          "Kayıt mümkünse e-posta kodu gönderildi. Kod 15 dakika geçerlidir.",
                        )
                      : t(
                          "أدخل رمز تطبيق التحقق لإكمال الدخول. صالح لمدة 5 دقائق.",
                          "Enter your authenticator code to finish signing in. This step expires in 5 minutes.",
                          "Giriş için doğrulayıcı kodunu girin. Bu adım 5 dakika geçerlidir.",
                        )}
                  </Alert>
                  <Field
                    label={
                      registering
                        ? t(
                            "رمز البريد (8 أرقام)",
                            "Email code (8 digits)",
                            "E-posta kodu (8 hane)",
                          )
                        : t(
                            "رمز التحقق (6 أرقام)",
                            "Authenticator code (6 digits)",
                            "Doğrulayıcı kodu (6 hane)",
                          )
                    }
                  >
                    <input
                      className={field}
                      required
                      pattern={registering ? "[0-9]{8}" : "[0-9]{6}"}
                      maxLength={registering ? 8 : 6}
                      inputMode="numeric"
                      autoComplete="one-time-code"
                      dir="ltr"
                      value={code}
                      onChange={(e) => setCode(e.target.value)}
                      autoFocus
                    />
                  </Field>
                </>
              )}
              <Button type="submit" busy={action.busy} disabled={action.retryAfter > 0}>
                <KeyRound size={17} />
                {challenge
                  ? t("تحقق وتابع", "Verify & continue", "Doğrula ve devam et")
                  : registering
                    ? t("إنشاء الحساب", "Create account", "Hesap oluştur")
                    : t("تسجيل الدخول", "Sign in", "Giriş yap")}
              </Button>
              {challenge && (
                <Button
                  variant="secondary"
                  onClick={() => {
                    setChallenge("");
                    setCode("");
                    action.setError("");
                  }}
                >
                  {t("العودة", "Back", "Geri")}
                </Button>
              )}
            </fieldset>
          </form>
          {!registering && !challenge && <a href="/forgot-password" className="portal-link mt-5">{t('نسيت كلمة المرور؟', 'Forgot password?', 'Parolanızı mı unuttunuz?')}</a>}
          <a
            className="portal-link mt-5"
            href={loginHref(next || "/account", !registering)}
          >
            {registering
              ? t(
                  "لديك حساب؟ تسجيل الدخول",
                  "Already have an account? Sign in",
                  "Hesabınız var mı? Giriş yapın",
                )
              : t(
                  "عميل جديد؟ إنشاء حساب",
                  "New customer? Create an account",
                  "Yeni misafir? Hesap oluşturun",
                )}
          </a>
        </Panel>
      </main>
    </div>
  );
}
