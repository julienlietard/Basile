import { ArrowUpRight, Timer } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { Profile } from "@/core/contracts";
import { Panel, PanelHeader } from "@/components/ui/Panel";
import { LoadingState } from "@/components/feedback/States";
import { useGameSessions } from "@/modules/networth/api";
import { SessionCard } from "./SessionCard";

/** Home page: the session being played (or the last one), live while the game runs. */
export function SessionWidget({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const sessions = useGameSessions(profile.id);
  const latest = sessions.data?.[0] ?? null;
  return (
    <Panel className="pb-4">
      <PanelHeader
        icon={<Timer />}
        title={t("dashboard.widgets.session")}
        actions={
          <Link
            to="/sessions"
            className="inline-flex items-center gap-1 rounded-chip text-[13px] text-primary hover:underline"
          >
            {t("sessions.all")}
            <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        }
      />
      <div className="px-5">
        {sessions.isLoading ? (
          <LoadingState />
        ) : latest ? (
          <SessionCard session={latest} compact />
        ) : (
          <p className="text-[13px] text-fg-muted">{t("sessions.emptyBody")}</p>
        )}
      </div>
    </Panel>
  );
}
