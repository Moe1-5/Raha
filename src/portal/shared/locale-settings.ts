import type { Language } from "../../i18n";
export const customerLanguages: Language[] = ["ar", "en", "tr"];
export const operationsLanguages: Language[] = ["ar", "en"];
export function initialPortalLanguage(
  stored: string | null,
  operations: boolean,
): Language {
  const allowed = operations ? operationsLanguages : customerLanguages;
  return allowed.includes(stored as Language) ? (stored as Language) : "ar";
}
export function portalLanguageKey(operations: boolean) {
  return operations ? "raha-operations-language" : "rihlat-language";
}
