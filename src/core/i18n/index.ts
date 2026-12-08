import i18n from "i18next";
import { initReactI18next } from "react-i18next";
import type { Language } from "@/core/contracts";
import { enGB } from "./locales/en-GB";
import { frFR } from "./locales/fr-FR";

export const DEFAULT_LANGUAGE: Language = "fr-FR";

export const resources = {
  "fr-FR": { translation: frFR },
  "en-GB": { translation: enGB },
} as const;

/** First-launch language: French for French-speaking systems, English otherwise. */
export function detectLanguage(navigatorLanguage: string | undefined): Language {
  return navigatorLanguage?.toLowerCase().startsWith("fr") ? "fr-FR" : "en-GB";
}

export function initI18n(language: Language = DEFAULT_LANGUAGE) {
  if (!i18n.isInitialized) {
    void i18n.use(initReactI18next).init({
      resources,
      lng: language,
      fallbackLng: DEFAULT_LANGUAGE,
      interpolation: { escapeValue: false },
      returnNull: false,
      initAsync: false,
    });
  }
  return i18n;
}

export async function applyLanguage(language: Language): Promise<void> {
  if (i18n.language !== language) await i18n.changeLanguage(language);
  document.documentElement.lang = language;
}

export { i18n };
