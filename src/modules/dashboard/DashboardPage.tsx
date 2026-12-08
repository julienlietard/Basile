import { useState } from "react";
import { EyeOff, LayoutGrid, Plus } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Profile, WidgetKey } from "@/core/contracts";
import { Page } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { Panel } from "@/components/ui/Panel";
import { EmptyState, ErrorState, LoadingState } from "@/components/feedback/States";
import { useUiStore } from "@/core/stores/ui";
import { useActiveProfile } from "@/modules/profile/api";
import { useDashboardWidgets } from "./api";
import { CustomizeDialog } from "./CustomizeDialog";
import { DataSourcesWidget, GoalsWidget, ProfileWidget, ShortcutsWidget } from "./widgets";

function Widget({ widgetKey, profile }: { widgetKey: WidgetKey; profile: Profile | null }) {
  switch (widgetKey) {
    case "profile":
      return profile ? <ProfileWidget profile={profile} /> : null;
    case "goals":
      return profile ? <GoalsWidget profile={profile} /> : null;
    case "shortcuts":
      return <ShortcutsWidget hasProfile={profile !== null} />;
    case "data_sources":
      return <DataSourcesWidget />;
  }
}

function Hero({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const details = [t(`regions.${profile.region}`), profile.guildName].filter(Boolean).join(", ");
  return (
    <div className="min-w-0 flex-1">
      <p className="text-[13px] text-fg-muted">{t("dashboard.title")}</p>
      <h1
        className="mt-1 truncate font-display text-[44px] leading-[1.05] font-medium text-fg"
        data-selectable
      >
        {profile.characterName}
      </h1>
      <p className="mt-2 text-sm text-fg-secondary">{details}</p>
    </div>
  );
}

function Welcome() {
  const { t } = useTranslation();
  const openProfileDialog = useUiStore((s) => s.openProfileDialog);
  return (
    <Panel className="relative mb-6 overflow-hidden px-8 py-9">
      <img
        src="/basile.svg"
        alt=""
        aria-hidden
        className="pointer-events-none absolute -top-10 -right-8 size-56 opacity-[0.07]"
        draggable={false}
      />
      <h1 className="font-display text-[34px] leading-tight font-medium text-fg">
        {t("dashboard.welcomeTitle")}
      </h1>
      <p className="mt-2 max-w-[56ch] text-[15px] text-fg-secondary">
        {t("dashboard.welcomeBody")}
      </p>
      <Button
        variant="primary"
        className="mt-6"
        onClick={() => openProfileDialog({ mode: "create" })}
      >
        <Plus />
        {t("dashboard.welcomeAction")}
      </Button>
    </Panel>
  );
}

export function DashboardPage() {
  const { t } = useTranslation();
  const { profile, isLoading, error } = useActiveProfile();
  const widgets = useDashboardWidgets();
  const [customizing, setCustomizing] = useState(false);

  if (isLoading || widgets.isLoading) {
    return (
      <Page>
        <LoadingState />
      </Page>
    );
  }
  if (error || widgets.error) {
    return (
      <Page>
        <ErrorState error={error ?? widgets.error} onRetry={() => void widgets.refetch()} />
      </Page>
    );
  }

  const visible = (widgets.data ?? []).filter(
    (w) => w.enabled && (profile || (w.key !== "profile" && w.key !== "goals")),
  );

  return (
    <Page>
      <div className="flex flex-wrap items-end gap-4 pb-8">
        {profile ? <Hero profile={profile} /> : <div className="flex-1" />}
        <Button variant="ghost" onClick={() => setCustomizing(true)}>
          <LayoutGrid />
          {t("dashboard.customize")}
        </Button>
      </div>

      {!profile && <Welcome />}

      {visible.length === 0 ? (
        <EmptyState
          icon={<EyeOff />}
          title={t("dashboard.allHiddenTitle")}
          body={t("dashboard.allHiddenBody")}
        />
      ) : (
        <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-2">
          {visible.map((w) => (
            <Widget key={w.key} widgetKey={w.key} profile={profile} />
          ))}
        </div>
      )}

      <CustomizeDialog
        open={customizing}
        onOpenChange={setCustomizing}
        widgets={widgets.data ?? []}
      />
    </Page>
  );
}
