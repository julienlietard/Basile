import { useEffect, useRef } from "react";
import { Outlet, useLocation } from "react-router";
import { useTranslation } from "react-i18next";
import { RotateCcw } from "lucide-react";
import { Sidebar } from "@/components/layout/Sidebar";
import { ErrorBoundary } from "@/components/feedback/ErrorBoundary";
import { Toaster } from "@/components/feedback/Toaster";
import { Button } from "@/components/ui/Button";
import { GoalFormDialog } from "@/modules/goals/GoalFormDialog";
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

  // Each screen starts at the top, like a desktop app switching views.
  useEffect(() => {
    mainRef.current?.scrollTo({ top: 0 });
  }, [location.pathname]);

  return (
    <div className="flex h-full bg-bg">
      <Sidebar />
      <main ref={mainRef} className="min-w-0 flex-1 overflow-y-auto">
        <ErrorBoundary key={location.pathname} fallback={(reset) => <ScreenError reset={reset} />}>
          <Outlet />
        </ErrorBoundary>
      </main>
      <ProfileFormDialog />
      <GoalFormDialog />
      <Toaster />
    </div>
  );
}
