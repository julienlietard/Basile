import { useCallback, useState } from "react";
import { AlertTriangle, ArrowLeft, Pencil, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import { REGIONS, type Build, type Region } from "@/core/contracts";
import { Page } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Select } from "@/components/ui/Field";
import { Panel, PanelHeader } from "@/components/ui/Panel";
import { EmptyState, ErrorState, LoadingState } from "@/components/feedback/States";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { toAppError } from "@/core/ipc/invoke";
import { formatNumber } from "@/core/utils/format";
import { useDefaultMarketRegion } from "@/modules/market/api";
import { formatAge } from "@/modules/market/freshness";
import { useAutoRefresh } from "@/modules/market/useAutoRefresh";
import { ItemIcon } from "@/modules/market/ItemIcon";
import { itemName } from "@/modules/market/items";
import { LinkedGuides } from "@/modules/activities/LinkedGuides";
import { useBuild, useBuildCost, useRefreshBuildCost } from "./api";
import { BuildMenu, FavoriteButton } from "./BuildActions";
import { Loadout, SlotTile } from "./Loadout";
import { isTwoHanded, slotOf } from "./logic";

const spin = (on: boolean) => (on ? "animate-spin motion-reduce:animate-none" : undefined);

function CostPanel({ build }: { build: Build }) {
  const { t, i18n } = useTranslation();
  const defaultRegion = useDefaultMarketRegion();
  const [chosen, setChosen] = useState<Region | null>(null);
  const region = chosen ?? defaultRegion;
  const cost = useBuildCost(build.id, region);
  const refresh = useRefreshBuildCost();
  const errorMessage = useErrorMessage();
  const { mutate } = refresh;

  // Prices refreshed on opening, then every few minutes while the build stays open.
  useAutoRefresh(
    region ? `${region}:${build.id}:${build.updatedAt}` : null,
    cost.data?.retrievedAt,
    (cost.data?.lines.length ?? 0) > 0,
    useCallback(() => region && mutate({ id: build.id, region }), [mutate, build.id, region]),
  );

  const data = cost.data;
  const age = (iso: string | null) => formatAge(iso, i18n.language) ?? "";

  return (
    <Panel className="pb-4">
      <PanelHeader
        title={t("builds.cost.title")}
        actions={
          <Button
            size="sm"
            variant="ghost"
            disabled={!region || refresh.isPending || build.slots.length === 0}
            onClick={() => region && mutate({ id: build.id, region })}
          >
            <RefreshCw className={spin(refresh.isPending)} aria-hidden />
            {refresh.isPending ? t("builds.cost.refreshing") : t("builds.cost.refresh")}
          </Button>
        }
      />
      <div className="px-5">
        <label className="flex items-center gap-3 text-[13px] text-fg-secondary">
          {t("builds.cost.region")}
          <span className="w-40">
            <Select
              value={region ?? ""}
              onChange={(e) => setChosen(e.target.value as Region)}
              className="h-8"
            >
              {REGIONS.map((r) => (
                <option key={r} value={r}>
                  {t(`regions.${r}`)}
                </option>
              ))}
            </Select>
          </span>
        </label>

        {refresh.error && (
          <p role="alert" className="mt-3 flex items-start gap-2 text-[13px] text-warning">
            <AlertTriangle className="mt-0.5 size-4 shrink-0" aria-hidden />
            <span>
              {errorMessage(refresh.error)} {t("builds.cost.failed")}
            </span>
          </p>
        )}

        {build.slots.length === 0 ? (
          <p className="py-6 text-[13px] text-fg-muted">{t("builds.cost.noSlots")}</p>
        ) : cost.isLoading || !data ? (
          cost.error ? (
            <ErrorState error={cost.error} onRetry={() => void cost.refetch()} />
          ) : (
            <LoadingState />
          )
        ) : (
          <>
            <div className="mt-4">
              <p className="text-[12.5px] text-fg-muted">
                {t(data.missing > 0 ? "builds.cost.knownTotal" : "builds.cost.total")}
              </p>
              <p className="tabular font-display text-[30px] leading-tight text-fg">
                {data.lines.some((l) => l.unitPrice !== null)
                  ? formatNumber(data.knownTotal, i18n.language)
                  : t("common.noData")}
              </p>
              {data.missing > 0 && (
                <p className="mt-1 text-[12.5px] text-warning">
                  {t("builds.cost.partial", { count: data.missing })}
                </p>
              )}
            </div>
            <ul className="mt-4 flex flex-col">
              {data.lines.map((line) => {
                const slot = slotOf(build, line.slot);
                return (
                  <li
                    key={line.slot}
                    className="flex items-start gap-3 border-t border-line-subtle py-2.5"
                  >
                    <ItemIcon itemId={line.itemId} quality={line.quality} size={32} />
                    <div className="min-w-0 flex-1">
                      <p className="text-[12px] text-fg-muted">{t(`builds.slots.${line.slot}`)}</p>
                      <p className="truncate text-[13px] text-fg">
                        {slot?.item ? itemName(slot.item, i18n.language) : line.itemId}
                      </p>
                    </div>
                    <div className="text-right">
                      {line.unitPrice === null ? (
                        <p className="text-[13px] text-fg-muted">{t("builds.cost.noPrice")}</p>
                      ) : (
                        <>
                          <p className="tabular text-sm text-fg">
                            {formatNumber(line.unitPrice, i18n.language)}
                          </p>
                          <p className="text-[11.5px] text-fg-muted">
                            {line.location &&
                              t("builds.cost.offer", {
                                location: t(`locations.${line.location}`),
                                quality: t(`qualities.q${(line.offerQuality ?? 1) as 1}`),
                              })}
                          </p>
                          {line.observedAt && (
                            <p className="text-[11.5px] text-fg-muted">{age(line.observedAt)}</p>
                          )}
                        </>
                      )}
                    </div>
                  </li>
                );
              })}
            </ul>
            <p className="mt-2 text-[12px] text-fg-muted">
              {data.retrievedAt
                ? t("builds.cost.retrieved", { age: age(data.retrievedAt) })
                : t("builds.cost.neverRetrieved")}
              {data.oldestObservedAt && (
                <> {t("builds.cost.oldest", { age: age(data.oldestObservedAt) })}</>
              )}
            </p>
          </>
        )}
        <p className="mt-3 max-w-[60ch] text-[12px] text-fg-muted">{t("builds.cost.hint")}</p>
      </div>
    </Panel>
  );
}

function BuildView({ build }: { build: Build }) {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const twoHanded = isTwoHanded(build.slots);
  return (
    <>
      <header className="flex flex-wrap items-start gap-x-6 gap-y-3 pb-7">
        <div className="min-w-0 flex-1">
          <h1 className="font-display text-[30px] leading-[1.15] font-medium text-fg">
            {build.name}
          </h1>
          <div className="mt-2 flex flex-wrap items-center gap-1.5">
            <Badge tone="secondary">{t(`builds.contents.${build.content}`)}</Badge>
            {build.groupSize && <Badge>{t(`builds.groups.${build.groupSize}`)}</Badge>}
            {build.tags.map((tag) => (
              <Badge key={tag}>{tag}</Badge>
            ))}
          </div>
        </div>
        <div className="flex items-center gap-1">
          <FavoriteButton build={build} />
          <Button onClick={() => void navigate(`/builds/${build.id}/edit`)}>
            <Pencil aria-hidden />
            {t("common.edit")}
          </Button>
          <BuildMenu build={build} onDeleted={() => void navigate("/builds")} />
        </div>
      </header>

      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_360px]">
        <div className="flex flex-col gap-6">
          <Panel className="pb-5">
            <PanelHeader title={t("builds.detail.equipment")} />
            <div className="px-5">
              <Loadout
                label={t("builds.detail.equipment")}
                renderSlot={(slot) => {
                  const s = slotOf(build, slot);
                  return (
                    <SlotTile
                      slot={slot}
                      item={s?.item ?? null}
                      itemId={s?.itemId ?? null}
                      quality={s?.quality ?? null}
                      blocked={slot === "off_hand" && twoHanded}
                      footer={
                        s?.item ? (
                          <Link
                            to={`/market/${encodeURIComponent(s.itemId)}`}
                            className="text-[12px] text-fg-secondary underline-offset-2 hover:text-fg hover:underline"
                            aria-label={`${t("nav.market")} — ${itemName(s.item, i18n.language)}`}
                          >
                            {t("nav.market")}
                          </Link>
                        ) : null
                      }
                    />
                  );
                }}
              />
              <p className="mt-3 text-[12px] text-fg-muted">{t("builds.detail.itemPowerHint")}</p>
            </div>
          </Panel>
          <Panel className="pb-5">
            <PanelHeader title={t("builds.detail.notes")} />
            <p className="max-w-[68ch] px-5 text-sm whitespace-pre-line text-fg-secondary">
              {build.notes ?? t("builds.detail.noNotes")}
            </p>
          </Panel>
        </div>
        <div className="flex flex-col gap-6">
          <CostPanel build={build} />
          <Panel className="px-5 py-4">
            <LinkedGuides
              guides={(g) => g.buildIds.includes(build.id)}
              start={{ buildIds: [build.id] }}
            />
          </Panel>
        </div>
      </div>
    </>
  );
}

export function BuildPage() {
  const { t } = useTranslation();
  const { buildId = "" } = useParams();
  const build = useBuild(buildId);
  return (
    <Page>
      <Link
        to="/builds"
        className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-fg-secondary hover:text-fg [&_svg]:size-4"
      >
        <ArrowLeft aria-hidden />
        {t("builds.detail.back")}
      </Link>
      {build.isLoading ? (
        <LoadingState />
      ) : build.error ? (
        toAppError(build.error).code === "not_found" ? (
          <EmptyState
            title={t("builds.detail.notFoundTitle")}
            body={t("builds.detail.notFoundBody")}
          />
        ) : (
          <ErrorState error={build.error} onRetry={() => void build.refetch()} />
        )
      ) : build.data ? (
        <BuildView build={build.data} />
      ) : null}
    </Page>
  );
}
