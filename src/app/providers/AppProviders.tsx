import { useEffect, useState, type ReactNode } from "react";
import { QueryClientProvider, type QueryClient } from "@tanstack/react-query";
import { I18nextProvider } from "react-i18next";
import { applyLanguage, detectLanguage, i18n } from "@/core/i18n";
import { createQueryClient } from "@/core/query/client";
import { useSettings } from "@/modules/settings/api";

/** Applies the persisted language once settings are loaded (navigator language until then). */
function LanguageSync() {
  const settings = useSettings();
  const stored = settings.data?.language;
  const loaded = settings.isSuccess;
  useEffect(() => {
    if (!loaded) return;
    void applyLanguage(stored ?? detectLanguage(navigator.language));
  }, [loaded, stored]);
  return null;
}

export function AppProviders({ children, client }: { children: ReactNode; client?: QueryClient }) {
  const [queryClient] = useState(() => client ?? createQueryClient());
  return (
    <QueryClientProvider client={queryClient}>
      <I18nextProvider i18n={i18n}>
        <LanguageSync />
        {children}
      </I18nextProvider>
    </QueryClientProvider>
  );
}
