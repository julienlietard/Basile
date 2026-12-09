import { useEffect, useRef } from "react";
import { Outlet, useLocation } from "react-router";
import { useTranslation } from "react-i18next";
import { RotateCcw } from "lucide-react";
import { biomeFor } from "@/components/layout/biomes";
import { Scenery } from "@/components/layout/Scenery";
import { Sidebar } from "@/components/layout/Sidebar";
import { ErrorBoundary } from "@/components/feedback/ErrorBoundary";
import { Toaster } from "@/components/feedback/Toaster";
import { Button } from "@/components/ui/Button";
import { AssistantBubble } from "@/modules/assistant/AssistantBubble";
import { useAutoCharacterSync } from "@/modules/character/api";
import { GoalFormDialog } from "@/modules/goals/GoalFormDialog";
import { useLiveGameData } from "@/modules/networth/api";
import { ProfileFormDialog } from "@/modules/profile/ProfileFormDialog";

function ScreenError({ reset }: { reset: () => void }) {
  const { t } = useTranslation();
  return (
    <div role="alert" className="mx-auto max-w-(--bn-content-max) px-10 pt-9">
      <h1 className="font-display text-[26px] font-medium text-fg">{t("errors.boundaryTitle")}</h1>
      <p className="mt-2 text-sm text-fg-secondary">{t("errors.boundaryBody")}</p>
      <Button className="mt-5" onClick={reset}>
        <RotateCcw />
        {t("errors.reload")}
      </Button>
    </div>
  );
}

export function AppShell() {
  const location = useLocation();
  const mainRef = useRef<HTMLElement>(null);
  useAutoCharacterSync();
  useLiveGameData();

  // Each screen starts at the top, like a desktop app switching views.
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [location.pathname]);

  return (
    <div className="flex h-full bg-bg">
      <Sidebar />
      <main ref={mainRef} className="min-w-0 flex-1 overflow-y-auto">
        {/* Each screen arrives with the same short movement (see bn-page-in). */}
        <div key={location.pathname} className="relative animate-page-in">
          <Scenery
            biome={biomeFor(location.pathname)}
            className="absolute inset-x-0 top-0 h-(--bn-scenery-height) w-full"
          />
          <div className="relative">
            <ErrorBoundary fallback={(reset) => <ScreenError reset={reset} />}>
              <Outlet />
            </ErrorBoundary>
          </div>
        </div>
      </main>
      <AssistantBubble />
      <ProfileFormDialog />
      <GoalFormDialog />
      <Toaster />
    </div>
  );
}
