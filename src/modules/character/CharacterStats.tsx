import { AlertTriangle, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { CharacterStats, Profile } from "@/core/contracts";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { LoadingState } from "@/components/feedback/States";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { toAppError } from "@/core/ipc/invoke";
import { cn } from "@/core/utils/cn";
import { formatNumber } from "@/core/utils/format";
import { formatAge } from "@/modules/market/freshness";
import { ItemIcon } from "@/modules/market/ItemIcon";
import { useCharacterOverview, useSyncCharacter, useSyncState } from "./api";
import { GuildEmblem } from "./visuals";

type StatKey = keyof Pick<
  CharacterStats,
  "pveTotal" | "killFame" | "gatheringTotal" | "craftingTotal" | "fishingFame" | "farmingFame"
>;

const STAT_KEYS: StatKey[] = [
  "pveTotal",
  "killFame",
  "gatheringTotal",
  "craftingTotal",
  "fishingFame",
  "farmingFame",
];

/** Official item icon illustrating each kind of fame (decorative, the label says it). */
const STAT_ICONS: Record<StatKey, string> = {
  pveTotal: "T8_MAIN_SWORD",
  killFame: "T8_2H_DUALSWORD",
  gatheringTotal: "T8_2H_TOOL_PICK",
  craftingTotal: "T8_2H_TOOL_HAMMER",
  fishingFame: "T8_2H_TOOL_FISHINGROD",
  farmingFame: "T8_FARM_PUMPKIN_SEED",
};

/** Official public data of the profile's character, synchronised automatically. */
export function CharacterStatsPanel({ profile }: { profile: Profile }) {
  const { t, i18n } = useTranslation();
  const overview = useCharacterOverview(profile.id);
  const sync = useSyncCharacter();
  const errorMessage = useErrorMessage();
  const { pending: syncing, error: failure } = useSyncState(profile.id);

  const snapshots = overview.data?.snapshots ?? [];
  const latest = snapshots.at(-1) ?? null;
  const previous = snapshots.at(-2) ?? null;

  const failureText = (() => {
    if (!failure) return null;
    const e = toAppError(failure);
    if (e.code === "not_found")
      return t("character.notFound", {
        name: profile.characterName,
        region: t(`regions.${profile.region}`),
      });
    if (e.code === "validation") return t("character.invalidName");
    return errorMessage(failure);
  })();

  return (
    <section aria-label={t("character.title")} className="border-t border-line-subtle px-5 py-4">
      <div className="flex flex-wrap items-center gap-2">
        <h3 className="text-[13px] font-semibold text-fg-secondary">{t("character.title")}</h3>
        <Badge tone="success">{t("dashboard.sources.official")}</Badge>
        <Button
          size="sm"
          variant="ghost"
          className="ml-auto"
          disabled={syncing}
          onClick={() => sync.mutate(profile.id)}
        >
          <RefreshCw
            className={cn(syncing && "animate-spin motion-reduce:animate-none")}
            aria-hidden
          />
          {syncing ? t("character.syncing") : t("character.sync")}
        </Button>
      </div>

      {failureText && (
        <p role="alert" className="mt-2 flex items-start gap-2 text-[13px] text-warning">
          <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
          {failureText}
        </p>
      )}

      {overview.isLoading ? (
        <LoadingState className="py-3" />
      ) : !latest ? (
        <p className="mt-2 text-[13px] text-fg-muted">
          {syncing ? t("character.firstSync") : t("character.neverSynced")}
        </p>
      ) : (
        <>
          <dl className="mt-3 grid grid-cols-2 gap-x-6 gap-y-3.5">
            <div>
              <dt className="text-[12px] text-fg-muted">{t("character.guild")}</dt>
              <dd className="flex items-center gap-2 text-sm text-fg">
                {latest.guildName ? (
                  <>
                    <GuildEmblem name={latest.guildName} size={18} />
                    {latest.guildName}
                  </>
                ) : (
                  <span className="text-fg-muted">{t("character.noGuild")}</span>
                )}
              </dd>
            </div>
            <div>
              <dt className="text-[12px] text-fg-muted">{t("character.alliance")}</dt>
              <dd className="text-sm text-fg">
                {latest.allianceName ?? (
                  <span className="text-fg-muted">{t("character.noAlliance")}</span>
                )}
              </dd>
            </div>
            {STAT_KEYS.map((key) => {
              const value = latest.stats[key];
              const before = previous?.stats[key] ?? null;
              const delta = value !== null && before !== null ? value - before : null;
              return (
                <div key={key} className="flex items-center gap-2.5">
                  <ItemIcon itemId={STAT_ICONS[key]} size={44} className="-my-1.5 -ml-1" />
                  <div className="min-w-0">
                    <dt className="text-[12px] text-fg-muted">{t(`character.stats.${key}`)}</dt>
                    <dd className="tabular text-sm text-fg">
                      {value === null ? (
                        <span className="text-fg-muted">{t("common.noData")}</span>
                      ) : (
                        formatNumber(value, i18n.language)
                      )}
                      {delta !== null && delta > 0 && (
                        <span className="ml-1.5 text-[12px] text-success">
                          +{formatNumber(delta, i18n.language)}
                        </span>
                      )}
                    </dd>
                  </div>
                </div>
              );
            })}
          </dl>
          <p className="mt-3 text-[12px] text-fg-muted">
            {t("character.syncedAt", {
              age: formatAge(overview.data?.syncedAt ?? null, i18n.language) ?? "",
            })}
            {latest.sourceTime && (
              <>
                {" "}
                {t("character.computedAt", {
                  age: formatAge(latest.sourceTime, i18n.language) ?? "",
                })}
              </>
            )}
          </p>
        </>
      )}
    </section>
  );
}
