import "i18next";
import type { frFR } from "./locales/fr-FR";

declare module "i18next" {
  interface CustomTypeOptions {
    defaultNS: "translation";
    resources: { translation: typeof frFR };
    returnNull: false;
  }
}
