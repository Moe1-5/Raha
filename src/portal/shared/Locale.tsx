import {
  createContext,
  useContext,
  useEffect,
  useState,
  type ReactNode,
} from "react";
import type { Language } from "../../i18n";
import type { Hotel, RoomType } from "../api";
import {
  customerLanguages,
  operationsLanguages,
  initialPortalLanguage,
  portalLanguageKey,
} from "./locale-settings";
const Context = createContext({
  language: "ar" as Language,
  setLanguage: (_: Language) => {},
  t: (ar: string, _en: string, _tr?: string) => ar,
  name: (value: Hotel | RoomType) => value.nameAr,
  availableLanguages: customerLanguages,
});
export function PortalLocale({
  children,
  operations = false,
}: {
  children: ReactNode;
  operations?: boolean;
}) {
  const availableLanguages = operations
    ? operationsLanguages
    : customerLanguages;
  const storageKey = portalLanguageKey(operations);
  const [language, updateLanguage] = useState<Language>(() =>
    initialPortalLanguage(operations ? (location.pathname.match(/^\/(?:admin|staff)\/(ar|en)\/?$/)?.[1] || localStorage.getItem(storageKey)) : localStorage.getItem(storageKey), operations),
  );
  const setLanguage = (value: Language) => {
    if (availableLanguages.includes(value)) updateLanguage(value);
  };
  useEffect(() => {
    document.documentElement.lang = language;
    document.documentElement.dir = language === "ar" ? "rtl" : "ltr";
    localStorage.setItem(storageKey, language);
    if (operations && /^\/(admin|staff)(?:\/(ar|en))?\/?$/.test(location.pathname)) {
      const section = location.pathname.split("/")[1];
      history.replaceState(null, "", `/${section}/${language}/${location.search}${location.hash}`);
    }
    document.title =
      language === "ar"
        ? "رحلة الراحة | الحجز والخدمات"
        : "Rihlat Al Raha | Reservations";
    const previous = document
      .querySelector('meta[name="robots"]')
      ?.getAttribute("content");
    let robots = document.querySelector('meta[name="robots"]');
    if (!robots) {
      robots = document.createElement("meta");
      robots.setAttribute("name", "robots");
      document.head.appendChild(robots);
    }
    robots.setAttribute("content", "noindex,nofollow");
    return () => {
      if (previous) robots?.setAttribute("content", previous);
      else robots?.remove();
    };
  }, [language, storageKey, operations]);
  const t = (ar: string, en: string, tr = en) =>
    language === "ar" ? ar : language === "tr" ? tr : en;
  const name = (value: Hotel | RoomType) =>
    language === "ar"
      ? value.nameAr
      : language === "tr"
        ? value.nameTr
        : value.nameEn;
  return (
    <Context.Provider
      value={{ language, setLanguage, t, name, availableLanguages }}
    >
      {children}
    </Context.Provider>
  );
}
export const useLocale = () => useContext(Context);
export function Languages() {
  const { language, setLanguage, availableLanguages } = useLocale();
  return (
    <div
      className="flex shrink-0 gap-1 rounded-full border border-coffee/10 bg-paper p-1"
      aria-label="Language"
    >
      {availableLanguages.map((l) => (
        <button
          type="button"
          key={l}
          lang={l}
          aria-label={
            l === "ar" ? "العربية" : l === "en" ? "English" : "Türkçe"
          }
          aria-pressed={language === l}
          onClick={() => setLanguage(l)}
          className={`grid min-h-9 min-w-9 place-items-center rounded-full text-xs font-extrabold ${language === l ? "bg-fawn text-coffee-deep" : "text-coffee/65 hover:bg-fawn-soft"}`}
        >
          {l === "ar" ? "ع" : l.toUpperCase()}
        </button>
      ))}
    </div>
  );
}
