import {
  ArrowUpRight,
  Database,
  Flag,
  HardDrive,
  Pencil,
  Plus,
  Store,
  UserRound,
  Users,
  Zap,
} from "lucide-react";
import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { DataSource, Profile } from "@/core/contracts";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Panel, PanelHeader } from "@/components/ui/Panel";
import { ErrorState, LoadingState } from "@/components/feedback/States";
import { useUiStore } from "@/core/stores/ui";
import { formatDateTime } from "@/core/utils/format";
import { CharacterStatsPanel } from "@/modules/character/CharacterStats";
import { useGoals } from "@/modules/goals/api";
import { DueLabel, GoalProgress } from "@/modules/goals/GoalItem";
import { useDataSources } from "./api";

const GOALS_PREVIEW = 4;

function Detail({ label, value }: { label: string; value: ReactNode }) {
  return (
    <div className="flex items-baseline justify-between gap-4 py-2">
      <dt className="text-[13px] text-fg-muted">{label}</dt>
      <dd className="truncate text-right text-[13px] text-fg" data-selectable>
        {value}
      </dd>
    </div>
  );
}

export function ProfileWidget({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const openProfileDialog = useUiStore((s) => s.openProfileDialog);
  const notProvided = <span className="text-fg-muted">{t("common.notProvided")}</span>;
  return (
    <Panel>
      <PanelHeader
        icon={<UserRound />}
        title={t("dashboard.widgets.profile")}
        actions={
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("dashboard.profile.edit")}
            title={t("dashboard.profile.edit")}
            onClick={() => openProfileDialog({ mode: "edit", profile })}
          >
            <Pencil />
          </Button>
        }
      />
      <dl className="divide-y divide-line-subtle px-5 pb-3">
        <Detail label={t("dashboard.profile.region")} value={t(`regions.${profile.region}`)} />
        <Detail
          label={t("dashboard.profile.guild")}
          value={
            profile.guildName ??
            // Synchronised with the publisher: no guild is a known fact, not missing data.
            (profile.dataOrigin === "albion_gameinfo" ? t("character.noGuild") : notProvided)
          }
        />
        <Detail
          label={t("profiles.fields.externalCharacterId")}
          value={profile.externalCharacterId ?? notProvided}
        />
        <Detail
          label={t("dashboard.profile.origin")}
          value={t(
            profile.dataOrigin === "albion_gameinfo"
              ? "profiles.origin.albion_gameinfo"
              : "profiles.origin.manual",
          )}
        />
      </dl>
      <CharacterStatsPanel profile={profile} />
    </Panel>
  );
}

export function GoalsWidget({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const goals = useGoals(profile.id);
  const openGoalDialog = useUiStore((s) => s.openGoalDialog);
  const active = goals.data?.filter((g) => g.status === "active") ?? [];
  const completed = (goals.data?.length ?? 0) - active.length;

  return (
    <Panel>
      <PanelHeader
        icon={<Flag />}
        title={t("dashboard.widgets.goals")}
        actions={
          <Button
            variant="ghost"
            size="icon"
            aria-label={t("goals.create")}
            title={t("goals.create")}
            onClick={() => openGoalDialog({ mode: "create" })}
          >
            <Plus />
          </Button>
        }
      />
      <div className="px-5 pb-4">
        {goals.isLoading ? (
          <LoadingState className="py-3" />
        ) : goals.error ? (
          <ErrorState error={goals.error} onRetry={() => void goals.refetch()} className="py-3" />
        ) : active.length === 0 ? (
          <div className="flex flex-col items-start gap-3 py-2">
            <p className="text-[13px] text-fg-secondary">{t("dashboard.goals.empty")}</p>
            <Button size="sm" onClick={() => openGoalDialog({ mode: "create" })}>
              <Plus />
              {t("dashboard.goals.emptyAction")}
            </Button>
          </div>
        ) : (
          <>
            <p className="pb-2 text-[13px] text-fg-secondary">
              {t("dashboard.goals.activeCount", { count: active.length })}
              {completed > 0 && (
                <span className="text-fg-muted">
                  , {t("dashboard.goals.completedCount", { count: completed })}
                </span>
              )}
            </p>
            <ul className="divide-y divide-line-subtle">
              {active.slice(0, GOALS_PREVIEW).map((g) => (
                <li key={g.id} className="py-2.5">
                  <div className="flex items-baseline gap-3">
                    <p className="min-w-0 flex-1 truncate text-[13.5px] text-fg">{g.title}</p>
                    {g.dueDate && <DueLabel dueDate={g.dueDate} />}
                  </div>
                  <GoalProgress goal={g} compact />
                </li>
              ))}
            </ul>
            {active.length > GOALS_PREVIEW && (
              <p className="pt-1 text-[12.5px] text-fg-muted">
                {t("dashboard.goals.more", { count: active.length - GOALS_PREVIEW })}
              </p>
            )}
          </>
        )}
        {(goals.data?.length ?? 0) > 0 && (
          <Link
            to="/goals"
            className="mt-3 inline-flex items-center gap-1 rounded-chip text-[13px] text-primary hover:underline"
          >
            {t("dashboard.goals.viewAll")}
            <ArrowUpRight className="size-3.5" aria-hidden />
          </Link>
        )}
      </div>
    </Panel>
  );
}

function Shortcut({
  icon,
  label,
  to,
  onClick,
}: {
  icon: ReactNode;
  label: string;
  to?: string;
  onClick?: () => void;
}) {
  const className =
    "flex h-10 items-center gap-2.5 rounded-control px-3 text-[13.5px] text-fg-secondary transition-colors duration-(--bn-duration) hover:bg-surface-hover hover:text-fg [&_svg]:size-4 [&_svg]:text-fg-muted";
  return to ? (
    <Link to={to} className={className}>
      {icon}
      {label}
    </Link>
  ) : (
    <button type="button" onClick={onClick} className={className}>
      {icon}
      {label}
    </button>
  );
}

export function ShortcutsWidget({ hasProfile }: { hasProfile: boolean }) {
  const { t } = useTranslation();
  const openGoalDialog = useUiStore((s) => s.openGoalDialog);
  const openProfileDialog = useUiStore((s) => s.openProfileDialog);
  return (
    <Panel>
      <PanelHeader icon={<Zap />} title={t("dashboard.widgets.shortcuts")} />
      <div className="grid grid-cols-1 gap-0.5 px-2 pb-3 sm:grid-cols-2">
        {/* Goals need a character: without one, the first shortcut creates the profile. */}
        {hasProfile ? (
          <Shortcut
            icon={<Plus />}
            label={t("dashboard.shortcuts.newGoal")}
            onClick={() => openGoalDialog({ mode: "create" })}
          />
        ) : (
          <Shortcut
            icon={<Plus />}
            label={t("profileSwitcher.create")}
            onClick={() => openProfileDialog({ mode: "create" })}
          />
        )}
        <Shortcut icon={<Store />} label={t("dashboard.shortcuts.market")} to="/market" />
        <Shortcut icon={<Users />} label={t("dashboard.shortcuts.profiles")} to="/profiles" />
        <Shortcut icon={<HardDrive />} label={t("dashboard.shortcuts.backup")} to="/settings" />
      </div>
    </Panel>
  );
}

function SourceStatus({ source }: { source: DataSource }) {
  const { t } = useTranslation();
  if (source.status === "enabled")
    return <Badge tone="success">{t("dashboard.sources.enabled")}</Badge>;
  if (source.status === "disabled") return <Badge>{t("dashboard.sources.disabled")}</Badge>;
  return <Badge tone="warning">{t("dashboard.sources.notConfigured")}</Badge>;
}

function sourceText(
  { i18n }: Pick<ReturnType<typeof useTranslation>, "i18n">,
  id: string,
  kind: "names" | "descriptions",
): string {
  // Source ids come from the database: looked up as data, not as typed keys. Unknown sources
  // (added by a newer version) fall back to their stable id.
  const text: unknown = i18n.getResource(
    i18n.resolvedLanguage ?? i18n.language,
    "translation",
    `dashboard.sources.${kind}.${id}`,
  );
  return typeof text === "string" ? text : id;
}

export function DataSourcesWidget() {
  const translation = useTranslation();
  const { t, i18n } = translation;
  const sources = useDataSources();
  return (
    <Panel>
      <PanelHeader icon={<Database />} title={t("dashboard.widgets.data_sources")} />
      <ul className="divide-y divide-line-subtle px-5 pb-3">
        <li className="py-3">
          <div className="flex items-center gap-2">
            <p className="flex-1 text-[13.5px] font-medium text-fg">
              {t("dashboard.sources.localTitle")}
            </p>
            <Badge tone="success">{t("dashboard.sources.localStatus")}</Badge>
          </div>
          <p className="mt-1 text-[12.5px] text-fg-muted">{t("dashboard.sources.localBody")}</p>
        </li>
        {sources.isLoading ? (
          <li>
            <LoadingState className="py-3" />
          </li>
        ) : sources.error ? (
          <li>
            <ErrorState
              error={sources.error}
              onRetry={() => void sources.refetch()}
              className="py-3"
            />
          </li>
        ) : (
          sources.data?.map((s) => {
            const lastSync = formatDateTime(s.lastSuccessAt, i18n.language);
            return (
              <li key={s.id} className="py-3">
                <div className="flex items-center gap-2">
                  <p className="flex-1 text-[13.5px] font-medium text-fg">
                    {sourceText(translation, s.id, "names")}
                  </p>
                  <SourceStatus source={s} />
                </div>
                <p className="mt-1 max-w-[60ch] text-[12.5px] text-fg-secondary">
                  {sourceText(translation, s.id, "descriptions")}
                </p>
                <p className="mt-1 text-[12px] text-fg-muted">
                  {s.isOfficial
                    ? t("dashboard.sources.official")
                    : t("dashboard.sources.community")}
                  ,{" "}
                  {lastSync
                    ? t("dashboard.sources.lastSync", { date: lastSync })
                    : t("dashboard.sources.neverSynced").toLowerCase()}
                </p>
              </li>
            );
          })
        )}
      </ul>
    </Panel>
  );
}
