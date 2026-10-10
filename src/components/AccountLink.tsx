import { UserRound } from "lucide-react";
import type { Language } from "../i18n";

/** Public account entry; roles and booking ownership are enforced by the API. */
export function AccountLink({ language }: { language: Language }) {
  const label =
    language === "ar"
      ? "حسابي وحجوزاتي"
      : language === "tr"
        ? "Hesabım ve rezervasyonlarım"
        : "My account & bookings";
  return (
    <a
      href="/account"
      title={label}
      aria-label={label}
      className="grid h-11 w-11 shrink-0 place-items-center rounded-2xl border border-coffee/15 bg-fawn-soft text-teal transition hover:border-teal hover:bg-fawn focus-visible:outline focus-visible:outline-2 focus-visible:outline-offset-4 focus-visible:outline-teal"
    >
      <UserRound size={22} aria-hidden="true" />
    </a>
  );
}
