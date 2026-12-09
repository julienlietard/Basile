import { Timer } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { Panel } from "@/components/ui/Panel";
import { EmptyState, ErrorState, LoadingState } from "@/components/feedback/States";
import { useGameSessions } from "@/modules/networth/api";
import { useActiveProfile } from "@/modules/profile/api";
import { SessionCard } from "./SessionCard";

/** Every play session read from the game for the active profile, most recent first. */
export function SessionsPage() {
  const { t } = useTranslation();
  const { profile, isLoading } = useActiveProfile();
  const sessions = useGameSessions(profile?.id ?? null);

  return (
    <Page>
      <PageHeader
        title={t("sessions.title")}
        subtitle={profile ? t("sessions.subtitle", { name: profile.characterName }) : undefined}
      />
      {isLoading || sessions.isLoading ? (
        <LoadingState />
      ) : !profile ? (
        <EmptyState
          icon={<Timer />}
          title={t("sessions.noProfile")}
          body={t("sessions.noProfileBody")}
        />
      ) : sessions.error ? (
        <ErrorState error={sessions.error} onRetry={() => void sessions.refetch()} />
      ) : (sessions.data ?? []).length === 0 ? (
        <EmptyState
          icon={<Timer />}
          title={t("sessions.emptyTitle")}
          body={t("sessions.emptyBody")}
        />
      ) : (
        <ol className="flex flex-col gap-4" aria-label={t("sessions.title")}>
          {sessions.data?.map((s) => (
            <li key={s.id}>
              <Panel className="px-5 py-4">
                <SessionCard session={s} />
              </Panel>
            </li>
          ))}
        </ol>
      )}
    </Page>
  );
}
