import { useEffect, useState } from "react";
import { readOperationsSession } from "./shared/operations-session";
import { loginHref } from "./shared/auth-routing";
import {
  BedDouble,
  Bell,
  CalendarDays,
  ClipboardList,
  CreditCard,
  Headphones,
  Hotel,
  LayoutDashboard,
  LogOut,
  Menu,
  ShieldCheck,
  Users,
  X,
} from "lucide-react";
import { Brand } from "../components/Brand";
import { api, type Hotel as HotelRecord, type Role, type Session } from "./api";
import { PortalLocale, Languages, useLocale } from "./shared/Locale";
import { useAction, useResource } from "./shared/hooks";
import { Alert, Button, Field, Loading, PageTitle, field } from "./shared/ui";
import { Catalog } from "./operations/Catalog";
import { Inventory } from "./operations/Inventory";
import { Bookings, Overview } from "./operations/Bookings";
import { SupportInbox } from "./operations/SupportInbox";
import { People, Security } from "./operations/People";
import { Finance } from "./operations/Finance";
import { Logs } from "./operations/Logs";
import { AdminBookingEmails } from './operations/AdminBookingEmails';
import { Discounts } from './operations/Discounts';
import { SiteMedia } from './operations/SiteMedia';
import { DemoTesting } from './operations/DemoTesting';
import { DemoSeedShortcut } from './operations/DemoSeedShortcut';
import { operationsLocation, saveOperationsLocation } from './shared/operations-location';

export function OperationsPage({ role }: { role: Role }) {
  return (
    <PortalLocale operations>
      <Operations role={role} />
    </PortalLocale>
  );
}
function Operations({ role }: { role: Role }) {
  const { t, name, language } = useLocale(),
    admin = role === "admin",
    action = useAction();
  const [session, setSession] = useState<Session | null>(() =>
      readOperationsSession(role),
    ),
    [verified, setVerified] = useState(false),
    [menu, setMenu] = useState(false),
    [hotelId, setHotelId] = useState(()=>operationsLocation(location.search,admin).hotelId),
    [tab, setTab] = useState(()=>operationsLocation(location.search,admin).tab);
  const tabs = admin
    ? [
        {
          id: "overview",
          title: t("نظرة عامة", "Overview", "Genel bakış"),
          icon: LayoutDashboard,
        },
        ...(import.meta.env.VITE_DEMO_ENV==='true'?[{id:'demo',title:t('بيانات الاختبار (Seeding)','Demo data / Seeding'),icon:LayoutDashboard}]:[]),
        {
          id: "catalog",
          title: t("الفنادق والغرف", "Hotels & rooms", "Oteller ve odalar"),
          icon: Hotel,
        },
        {
          id: "inventory",
          title: t(
            "التوفر والأسعار",
            "Availability & rates",
            "Müsaitlik ve fiyatlar",
          ),
          icon: CalendarDays,
        },
        {
          id: "bookings",
          title: t("الحجوزات", "Reservations", "Rezervasyonlar"),
          icon: BedDouble,
        },
        {
          id: "support",
          title: t("خدمة العملاء", "Customer support", "Müşteri desteği"),
          icon: Headphones,
        },
        {
          id: "staff",
          title: t("الموظفون", "Hotel staff", "Personel"),
          icon: Users,
        },
        {
          id: "customers",
          title: t("العملاء", "Customers", "Misafirler"),
          icon: Users,
        },
        {
          id: "finance",
          title: t(
            "الدفع والتسويات",
            "Payments & ledger",
            "Ödemeler ve kayıtlar",
          ),
          icon: CreditCard,
        },
        {
          id: "notifications",
          title: t("الإشعارات", "Notifications", "Bildirimler"),
          icon: Bell,
        },
        {
          id: "audit",
          title: t("سجل العمليات", "Audit trail", "İşlem geçmişi"),
          icon: ClipboardList,
        },
        {
          id: "security",
          title: t("أمان الحساب", "Account security", "Hesap güvenliği"),
          icon: ShieldCheck,
        },
        {id:'discounts',title:t('رموز الخصم','Discount codes'),icon:CreditCard},
        {id:'media',title:t('صور الموقع والعروض','Site images & offers'),icon:Hotel},
      ]
    : [
        {
          id: "overview",
          title: t(
            "وصول ومغادرة",
            "Arrivals & departures",
            "Giriş ve çıkışlar",
          ),
          icon: LayoutDashboard,
        },
        {
          id: "inventory",
          title: t("حجب الغرف", "Offline room blocks", "Oda blokları"),
          icon: BedDouble,
        },
        {
          id: "security",
          title: t("أمان الحساب", "Account security", "Hesap güvenliği"),
          icon: ShieldCheck,
        },
      ];
  const hotels = useResource<{ hotels: HotelRecord[] }>(
    session && verified
      ? admin
        ? "/v1/admin/hotels"
        : "/v1/staff/hotels"
      : null,
    session?.token,
  );
  function clearSession() {
    sessionStorage.removeItem(`raha-${role}-session`);
    setSession(null);
    setVerified(false);
    setMenu(false);
    setHotelId("");
  }
  useEffect(() => {
    if (!session) return;
    const expired = (event: Event) => {
      if ((event as CustomEvent).detail === session.token) {
        clearSession();
        action.setError(
          t(
            "انتهت جلسة الدخول.",
            "Your session expired.",
            "Oturumunuz sona erdi.",
          ),
        );
      }
    };
    window.addEventListener("raha-session-expired", expired);
    const timer = setTimeout(
      clearSession,
      Math.max(0, session.expiresAt - Date.now()),
    );
    let alive = true;
    api<{ user: Session["user"] }>("/v1/auth/me", { token: session.token })
      .then((response) => {
        if (!alive) return;
        if (response.user.role !== role) clearSession();
        else setVerified(true);
      })
      .catch((e) => {
        if (alive) {
          clearSession();
          action.setError(e.message);
        }
      });
    return () => {
      alive = false;
      window.removeEventListener("raha-session-expired", expired);
      clearTimeout(timer);
    };
  }, [session, role]);
  useEffect(() => {
    if (
      !admin &&
      hotels.data &&
      !hotels.data.hotels.some((h) => h.id === hotelId)
    )
      setHotelId(hotels.data.hotels[0]?.id || "");
  }, [hotels.data, admin, hotelId]);

  async function logout() {
    try {
      if (session)
        await api("/v1/auth/logout", { method: "POST", token: session.token });
    } finally {
      clearSession();
    }
  }
  const active = tabs.find((item) => item.id === tab) || tabs[0];
  function openTab(id: string) {
    setTab(id);
    saveOperationsLocation(admin, { tab: id });
    setMenu(false);
    action.setError('');
    window.scrollTo({ top: 0 });
  }
  useEffect(()=>{saveOperationsLocation(admin,{tab,hotelId});},[admin,tab,hotelId]);
  const description = admin
    ? t(
        "إدارة حجوزات واضحة. ضيافة أكثر راحة.",
        "Thoughtful hospitality starts with clear operations.",
        "İyi misafirperverlik net operasyonlarla başlar.",
      )
    : t(
        "كل ما تحتاجه لاستقبال ضيوفك اليوم.",
        "Everything you need to welcome today’s guests.",
        "Bugünkü misafirleri karşılamak için gerekenler.",
      );
  useEffect(() => {
    if (!session)
      window.location.replace(loginHref(`/${admin ? "admin" : "staff"}/${language}/`));
  }, [session, admin, language]);
  if (!session)
    return (
      <div className="portal-root mx-auto max-w-xl p-8">
        <Loading />
      </div>
    );
  if (!verified)
    return (
      <div className="portal-root mx-auto max-w-xl p-8">
        <Loading />
      </div>
    );
  const props = {
    token: session.token,
    role,
    hotelId,
    hotels: hotels.data?.hotels || [],
    refreshHotels: hotels.refresh,
  };
  return (
    <div className="portal-root">
      <header className="sticky top-0 z-30 border-b border-coffee/10 bg-paper/95 backdrop-blur">
        <div className="flex flex-wrap items-center justify-between gap-3 px-4 py-3 sm:px-6">
          <div className="flex items-center gap-3">
            <Brand href="/" />
            <span className="hidden rounded-full bg-fawn-soft px-3 py-2 text-xs font-bold sm:inline">
              {admin
                ? t("الإدارة", "Administration", "Yönetim")
                : t("عمليات الفندق", "Hotel operations", "Otel işlemleri")}
            </span>
          </div>
          <div className="flex flex-wrap items-center justify-end gap-2">
            <DemoSeedShortcut admin={admin} demo={import.meta.env.VITE_DEMO_ENV==='true'} onOpen={()=>openTab('demo')} />
            <Languages />
            <button
              type="button"
              className="grid h-11 w-11 place-items-center rounded-xl border border-coffee/10 lg:hidden"
              aria-label={t("قائمة البوابة", "Portal menu", "Portal menüsü")}
              aria-expanded={menu}
              aria-controls="operations-navigation"
              onClick={() => setMenu(!menu)}
            >
              {menu ? <X /> : <Menu />}
            </button>
          </div>
        </div>
      </header>
      <div className="mx-auto grid max-w-[100rem] items-start lg:grid-cols-[16rem_1fr]">
        <aside
          id="operations-navigation"
          className={`${menu ? "block" : "hidden"} border-b border-coffee/10 bg-paper p-4 lg:sticky lg:top-[6rem] lg:block lg:min-h-[calc(100vh-6rem)] lg:border-b-0 lg:border-e lg:p-5`}
        >
          <p
            className="mb-5 break-all text-xs leading-6 text-coffee/50"
            dir="ltr"
          >
            {session.user.email}
          </p>
          <nav
            className="grid grid-cols-2 gap-1 lg:grid-cols-1"
            aria-label={t(
              "أقسام البوابة",
              "Portal sections",
              "Portal bölümleri",
            )}
          >
            {tabs.map((item) => (
              <button
                type="button"
                key={item.id}
                aria-current={tab === item.id ? "page" : undefined}
                onClick={() => openTab(item.id)}
                className={`flex min-h-12 items-center gap-3 rounded-xl px-3 py-3 text-start text-sm font-bold ${tab === item.id ? "bg-teal text-white" : "text-coffee/65 hover:bg-fawn-soft"}`}
              >
                <item.icon size={18} className="shrink-0" />
                <span>{item.title}</span>
              </button>
            ))}
          </nav>
          <div className="mt-6 grid gap-2 border-t border-coffee/10 pt-5">
            <a href="/" className="portal-link">
              {t("الموقع العام", "Public website", "Web sitesi")}
            </a>
            <Button
              variant="secondary"
              onClick={() => {
                void logout().catch(() => {});
              }}
            >
              <LogOut size={16} />
              {t("تسجيل الخروج", "Sign out", "Çıkış")}
            </Button>
          </div>
        </aside>
        <main className="min-w-0 px-4 py-7 sm:px-6 lg:px-8">
          <PageTitle
            eyebrow={
              admin
                ? t(
                    "إدارة الضيافة",
                    "Hospitality workspace",
                    "Misafirperverlik çalışma alanı",
                  )
                : t("فريق الضيافة", "Hospitality team", "Otel ekibi")
            }
            title={active.title}
            body={description}
          />
          <Alert>{action.error || hotels.error}</Alert>
          {[
            "overview",
            "catalog",
            "inventory",
            "bookings",
            "staff",
            "finance",
          ].includes(tab) && (
            <div className="mb-6 rounded-2xl border border-coffee/10 bg-fawn-soft/40 p-4">
              <Field label={t("الفندق الحالي", "Current hotel", "Seçili otel")}>
                <select
                  className={field}
                  disabled={hotels.loading}
                  value={hotelId}
                  onChange={(e) => {setHotelId(e.target.value);saveOperationsLocation(admin,{hotelId:e.target.value});}}
                >
                  <option value="">
                    {admin
                      ? t(
                          "كل الفنادق / اختر للإدارة",
                          "All hotels / choose to manage",
                          "Tüm oteller / yönetmek için seçin",
                        )
                      : t("اختر الفندق", "Select a hotel", "Otel seçin")}
                  </option>
                  {props.hotels.map((h) => (
                    <option key={h.id} value={h.id}>
                      {name(h)}
                    </option>
                  ))}
                </select>
              </Field>
            </div>
          )}
          {tab === "overview" && <Overview key={hotelId} {...props} />}
          {tab === "catalog" && admin && <Catalog {...props} />}
          {tab==='discounts'&&admin&&<Discounts {...props}/>}
          {tab==='media'&&admin&&<SiteMedia token={props.token}/>}
          {tab==='demo'&&admin&&import.meta.env.VITE_DEMO_ENV==='true'&&<DemoTesting token={props.token}/>}
          {tab === "inventory" && <Inventory key={hotelId} {...props} />}
          {tab === "bookings" && admin && <Bookings key={hotelId} {...props} />}
          {tab === "support" && admin && <SupportInbox {...props} />}
          {(tab === "staff" || tab === "customers") && admin && (
            <People key={tab} {...props} kind={tab} />
          )}
          {tab === "finance" && admin && <Finance key={hotelId} {...props} />}
          {tab === 'notifications' && admin && <AdminBookingEmails key={session.token} token={session.token} />}
          {(tab === "notifications" || tab === "audit") && admin && (
            <Logs key={tab} {...props} kind={tab} />
          )}
          {tab === "security" && (
            <Security role={role} token={session.token} onChanged={clearSession} />
          )}
          <footer className="mt-10 border-t border-coffee/10 py-5 text-xs leading-7 text-coffee/45">
            {t(
              "رحلة الراحة · مساحة العمل",
              "Rihlat Al Raha · Workspace",
              "Rihlat Al Raha · Çalışma alanı",
            )}{" "}
            ·{" "}
            {t(
              "توقيت العمليات: السعودية",
              "Operations timezone: Saudi Arabia",
              "İşlem saati: Suudi Arabistan",
            )}
          </footer>
        </main>
      </div>
    </div>
  );
}
