import { useDeferredValue, useMemo, useState } from "react";
import { ArrowLeft, BookOpen, ExternalLink, Plus, RefreshCw, Search, Trophy } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate } from "react-router";
import {
  GUIDE_ACTIVITIES,
  GUIDE_ROLES,
  META_SIZES,
  REGIONS,
  type GroupSize,
  type GuideKind,
  type MetaBuild,
  type MetaChoice,
  type MetaGrouping,
  type MetaGuide,
  type MetaItem,
  type MetaQuery,
  type MetaSize,
  type MetaSort,
  type Region,
} from "@/core/contracts";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";
import { Panel } from "@/components/ui/Panel";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Switch } from "@/components/ui/Switch";
import { EmptyState, ErrorState, LoadingState } from "@/components/feedback/States";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { toast } from "@/core/stores/toast";
import { cn } from "@/core/utils/cn";
import { formatNumber } from "@/core/utils/format";
import { CatalogGate } from "@/modules/builds/CatalogGate";
import { useDefaultMarketRegion } from "@/modules/market/api";
import { formatAge } from "@/modules/market/freshness";
import { ItemIcon } from "@/modules/market/ItemIcon";
import { itemName } from "@/modules/market/items";
import {
  openExternal,
  useCollectMeta,
  useMetaDetail,
  useMetaGuides,
  useMetaPvp,
  useRefreshMetaGuides,
  useSetMetaAutoCollect,
} from "./api";
import {
  MIN_GAMES,
  PERIODS,
  draftFromMeta,
  filterGuides,
  guideItems,
  isStale,
  percent,
  type MetaStart,
  type Period,
} from "./logic";

type Tab = "pvp" | "guides";

/** Group size of a saved build, from the killboard's attacker count. */
const GROUP_OF_SIZE: Record<MetaSize, GroupSize> = {
  solo: "solo",
  small: "group",
  medium: "group",
  large: "zvz",
};

function useOpenEditor() {
  const navigate = useNavigate();
  return (start: MetaStart) => void navigate("/builds/new", { state: { metaStart: start } });
}

/** Name of an item in the interface language, or its game id when the catalogue lacks it. */
function useItemLabel() {
  const { i18n } = useTranslation();
  return (entry: { itemId: string; item: MetaItem["item"] }) =>
    entry.item ? itemName(entry.item, i18n.language) : entry.itemId;
}

/** The worn set, icon by icon; names are given to screen readers and on hover. */
function ItemStrip({ items, size = 40 }: { items: MetaItem[]; size?: number }) {
  const label = useItemLabel();
  return (
    <ul className="flex flex-wrap gap-1">
      {items.map((entry) => (
        <li key={entry.slot} title={label(entry)}>
          <ItemIcon itemId={entry.itemId} size={size} />
          <span className="sr-only">{label(entry)}</span>
        </li>
      ))}
    </ul>
  );
}

export function MetaPage() {
  const { t } = useTranslation();
  const [tab, setTab] = useState<Tab>("pvp");
  return (
    <Page>
      <Link
        to="/builds"
        className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-fg-secondary hover:text-fg [&_svg]:size-4"
      >
        <ArrowLeft aria-hidden />
        {t("meta.backToBuilds")}
      </Link>
      <PageHeader
        title={t("meta.title")}
        subtitle={t("meta.subtitle")}
        actions={
          <SegmentedControl
            label={t("meta.tabs.label")}
            value={tab}
            onChange={setTab}
            options={[
              { value: "pvp", label: t("meta.tabs.pvp") },
              { value: "guides", label: t("meta.tabs.guides") },
            ]}
          />
        }
      />
      <CatalogGate className="pt-0" />
      {tab === "pvp" ? <PvpStats /> : <Guides />}
    </Page>
  );
}

// ----- Killboard statistics -----

function PvpStats() {
  const { t, i18n } = useTranslation();
  const errorMessage = useErrorMessage();
  const defaultRegion = useDefaultMarketRegion();
  const [regionChoice, setRegion] = useState<Region | null>(null);
  const region = regionChoice ?? defaultRegion ?? "europe";
  const [text, setText] = useState("");
  const search = useDeferredValue(text).trim();
  const [days, setDays] = useState<Period>(7);
  const [size, setSize] = useState<MetaSize | null>(null);
  const [grouping, setGrouping] = useState<MetaGrouping>("weapon");
  const [sort, setSort] = useState<MetaSort>("score");
  const [minGames, setMinGames] = useState<number>(10);
  const query: MetaQuery = {
    region,
    days,
    size,
    grouping,
    sort,
    search: search.length >= 2 ? search : null,
    minGames,
  };
  const view = useMetaPvp(query);
  const collect = useCollectMeta();
  const setAuto = useSetMetaAutoCollect();
  const [open, setOpen] = useState<string | null>(null);

  const num = (n: number) => formatNumber(n, i18n.language) ?? "";
  const date = (iso: string) =>
    new Intl.DateTimeFormat(i18n.language, { day: "numeric", month: "short" }).format(
      new Date(iso),
    );
  const onCollect = () =>
    collect.mutate(region, {
      onSuccess: (r) => toast.success(t("meta.pvp.collected", { count: r.newKills })),
      onError: (e) => toast.error(errorMessage(e)),
    });

  const data = view.data;
  return (
    <>
      <Panel className="mb-4 p-5">
        <p className="max-w-[80ch] text-[13px] text-fg-secondary">{t("meta.pvp.intro")}</p>
        <div className="mt-4 flex flex-wrap items-center gap-x-5 gap-y-3">
          <Button variant="primary" onClick={onCollect} disabled={collect.isPending}>
            <RefreshCw className={cn(collect.isPending && "animate-spin")} />
            {collect.isPending ? t("meta.pvp.collecting") : t("meta.pvp.collect")}
          </Button>
          <div className="flex items-center gap-2">
            <Switch
              aria-labelledby="meta-auto-label"
              aria-describedby="meta-auto-hint"
              checked={data?.autoCollect ?? false}
              onCheckedChange={(on) =>
                setAuto.mutate(on, { onError: (e) => toast.error(errorMessage(e)) })
              }
            />
            <span id="meta-auto-label" className="text-[13px] text-fg">
              {t("meta.pvp.autoCollect")}
            </span>
          </div>
          <p id="meta-auto-hint" className="text-[12.5px] text-fg-muted">
            {collect.isPending ? t("meta.pvp.collectHint") : t("meta.pvp.autoCollectHint")}
          </p>
        </div>
        {data && (
          <p className="tabular mt-3 text-[12.5px] text-fg-muted">
            {[
              t("meta.pvp.kills", { count: data.killCount }),
              data.oldestAt && data.newestAt
                ? t("meta.pvp.range", { from: date(data.oldestAt), to: date(data.newestAt) })
                : null,
              data.lastCollectedAt
                ? t("meta.pvp.lastCollected", {
                    age: formatAge(data.lastCollectedAt, i18n.language) ?? "",
                  })
                : t("meta.pvp.neverCollected"),
            ]
              .filter(Boolean)
              .join(", ")}
          </p>
        )}
      </Panel>

      <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(220px,1.4fr)_repeat(5,minmax(0,1fr))]">
        <Field label={t("meta.pvp.searchLabel")}>
          {(p) => (
            <div className="relative">
              <Search
                aria-hidden
                className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-muted"
              />
              <Input
                {...p}
                type="search"
                className="pl-9"
                placeholder={t("meta.pvp.searchPlaceholder")}
                value={text}
                onChange={(e) => setText(e.target.value)}
              />
            </div>
          )}
        </Field>
        <Field label={t("meta.pvp.region")}>
          {(p) => (
            <Select {...p} value={region} onChange={(e) => setRegion(e.target.value as Region)}>
              {REGIONS.map((r) => (
                <option key={r} value={r}>
                  {t(`regions.${r}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t("meta.pvp.period")}>
          {(p) => (
            <Select {...p} value={days} onChange={(e) => setDays(Number(e.target.value) as Period)}>
              {PERIODS.map((d) => (
                <option key={d} value={d}>
                  {t(`meta.pvp.periods.${d}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t("meta.pvp.size")}>
          {(p) => (
            <Select
              {...p}
              value={size ?? "all"}
              onChange={(e) =>
                setSize(e.target.value === "all" ? null : (e.target.value as MetaSize))
              }
            >
              <option value="all">{t("meta.pvp.sizes.all")}</option>
              {META_SIZES.map((s) => (
                <option key={s} value={s}>
                  {t(`meta.pvp.sizes.${s}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t("meta.pvp.sort")}>
          {(p) => (
            <Select {...p} value={sort} onChange={(e) => setSort(e.target.value as MetaSort)}>
              {(["score", "popular", "win_rate"] as const).map((s) => (
                <option key={s} value={s}>
                  {t(`meta.pvp.sorts.${s}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t("meta.pvp.minGames")}>
          {(p) => (
            <Select {...p} value={minGames} onChange={(e) => setMinGames(Number(e.target.value))}>
              {MIN_GAMES.map((n) => (
                <option key={n} value={n}>
                  {n}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <div className="mb-4 flex flex-wrap items-center gap-3">
        <SegmentedControl
          label={t("meta.pvp.grouping")}
          value={grouping}
          onChange={(g) => {
            setGrouping(g);
            setOpen(null);
          }}
          options={[
            { value: "weapon", label: t("meta.pvp.groupings.weapon") },
            { value: "build", label: t("meta.pvp.groupings.build") },
          ]}
        />
        <p className="max-w-[80ch] text-[12.5px] text-fg-muted">
          {t("meta.pvp.scoreHint")} {size !== "solo" && t("meta.pvp.groupNote")}{" "}
          {t("meta.pvp.tierNote")}
        </p>
      </div>

      {view.isLoading ? (
        <LoadingState />
      ) : view.error ? (
        <ErrorState error={view.error} onRetry={() => void view.refetch()} />
      ) : !data || data.killCount === 0 ? (
        <EmptyState
          icon={<Trophy />}
          title={t("meta.pvp.emptyTitle")}
          body={t("meta.pvp.emptyBody")}
          action={
            <Button variant="primary" onClick={onCollect} disabled={collect.isPending}>
              <RefreshCw />
              {t("meta.pvp.collect")}
            </Button>
          }
        />
      ) : data.builds.length === 0 ? (
        <EmptyState title={t("meta.pvp.noResultTitle")} body={t("meta.pvp.noResultBody")} />
      ) : (
        <ol className={cn("flex flex-col gap-2", view.isFetching && "opacity-70")}>
          {data.builds.map((build, index) => (
            <BuildRow
              key={build.key}
              build={build}
              rank={index + 1}
              grouping={grouping}
              query={query}
              open={open === build.key}
              onToggle={() => setOpen(open === build.key ? null : build.key)}
              num={num}
            />
          ))}
        </ol>
      )}
    </>
  );
}

function Stat({ label, children }: { label: string; children: React.ReactNode }) {
  return (
    <div className="min-w-0">
      <dt className="text-[11.5px] text-fg-muted">{label}</dt>
      <dd className="tabular text-[14px] text-fg">{children}</dd>
    </div>
  );
}

function BuildRow({
  build,
  rank,
  grouping,
  query,
  open,
  onToggle,
  num,
}: {
  build: MetaBuild;
  rank: number;
  grouping: MetaGrouping;
  query: MetaQuery;
  open: boolean;
  onToggle: () => void;
  num: (n: number) => string;
}) {
  const { t, i18n } = useTranslation();
  const label = useItemLabel();
  const weapon = build.items.find((i) => i.slot === "main_hand");
  const games = build.wins + build.losses;
  const detailId = `meta-detail-${rank}`;
  return (
    <li>
      <Panel className="p-4">
        <div className="flex flex-wrap items-center gap-x-5 gap-y-3">
          <span className="tabular w-10 shrink-0 font-display text-[18px] text-secondary">
            {t("meta.pvp.rank", { rank })}
          </span>
          <div className="min-w-[220px] flex-1">
            <p className="mb-1.5 truncate text-[14px] font-medium text-fg">
              {weapon ? label(weapon) : build.key}
            </p>
            <ItemStrip items={build.items} />
          </div>
          <dl className="grid grid-cols-3 gap-x-5 gap-y-1 sm:grid-cols-5">
            <Stat label={t("meta.pvp.winRate")}>
              <span className="flex items-center gap-2">
                {percent(build.winRate, i18n.language)}
                <span
                  aria-hidden
                  className="h-1.5 w-12 overflow-hidden rounded-full bg-line-subtle"
                >
                  <span
                    className="block h-full rounded-full bg-primary-fill"
                    style={{ width: `${Math.round(build.winRate * 100)}%` }}
                  />
                </span>
              </span>
            </Stat>
            <Stat label={t("meta.pvp.score")}>{percent(build.score, i18n.language)}</Stat>
            <Stat label={t("meta.pvp.wins")}>{num(build.wins)}</Stat>
            <Stat label={t("meta.pvp.losses")}>{num(build.losses)}</Stat>
            <Stat label={t("meta.pvp.itemPower")}>
              {build.averageItemPower === null ? (
                <span className="text-fg-muted">{t("common.noData")}</span>
              ) : (
                num(Math.round(build.averageItemPower))
              )}
            </Stat>
          </dl>
          <div className="flex items-center gap-2">
            <span className="text-[12px] text-fg-muted">
              {[
                t("meta.pvp.fights", { count: games }),
                grouping === "weapon" ? t("meta.pvp.variants", { count: build.variants }) : null,
                t("meta.pvp.lastSeen", { age: formatAge(build.lastSeenAt, i18n.language) ?? "" }),
              ]
                .filter(Boolean)
                .join(", ")}
            </span>
            <Button
              size="sm"
              variant="ghost"
              aria-expanded={open}
              aria-controls={detailId}
              onClick={onToggle}
            >
              {open ? t("meta.pvp.hideDetails") : t("meta.pvp.details")}
            </Button>
          </div>
        </div>
        {open && (
          <div id={detailId} className="mt-4 border-t border-line-subtle pt-4">
            <BuildDetail build={build} query={query} grouping={grouping} />
          </div>
        )}
      </Panel>
    </li>
  );
}

function Choices({ title, choices }: { title: string; choices: MetaChoice[] }) {
  const { t } = useTranslation();
  const label = useItemLabel();
  return (
    <div>
      <h4 className="mb-2 text-[12.5px] font-medium text-fg-secondary">{title}</h4>
      {choices.length === 0 ? (
        <p className="text-[13px] text-fg-muted">{t("meta.pvp.detail.none")}</p>
      ) : (
        <ul className="flex flex-col gap-1.5">
          {choices.map((c) => (
            <li key={c.itemId} className="flex items-center gap-2 text-[13px]">
              <ItemIcon itemId={c.itemId} size={32} />
              <span className="min-w-0 flex-1 truncate text-fg">{label(c)}</span>
              <span className="tabular text-fg-muted">
                {t("meta.pvp.detail.uses", { count: c.count })}
              </span>
            </li>
          ))}
        </ul>
      )}
    </div>
  );
}

function BuildDetail({
  build,
  query,
  grouping,
}: {
  build: MetaBuild;
  query: MetaQuery;
  grouping: MetaGrouping;
}) {
  const { t, i18n } = useTranslation();
  const detail = useMetaDetail(query, build.key);
  const openEditor = useOpenEditor();
  const label = useItemLabel();
  if (detail.isLoading) return <LoadingState />;
  if (detail.error)
    return <ErrorState error={detail.error} onRetry={() => void detail.refetch()} />;
  const d = detail.data;
  if (!d) return null;
  const weapon = build.items.find((i) => i.slot === "main_hand");
  const create = (items: MetaItem[]) =>
    openEditor({
      name: t("meta.createdName", { name: weapon ? label(weapon) : build.key }),
      content: "pvp",
      ...(query.size ? { groupSize: GROUP_OF_SIZE[query.size] } : {}),
      draft: draftFromMeta(items, [
        { slot: "food", choice: d.foods[0] },
        { slot: "potion", choice: d.potions[0] },
        { slot: "mount", choice: d.mounts[0] },
      ]),
    });
  return (
    <div className="flex flex-col gap-5">
      <div className="grid gap-5 md:grid-cols-4">
        <div>
          <h4 className="mb-2 text-[12.5px] font-medium text-fg-secondary">
            {t("meta.pvp.detail.sizes")}
          </h4>
          <dl className="flex flex-col gap-1 text-[13px]">
            {d.sizes.map((s) => (
              <div key={s.size} className="flex justify-between gap-3">
                <dt className="text-fg-secondary">{t(`meta.pvp.sizes.${s.size}`)}</dt>
                <dd className="tabular text-fg">
                  {t("meta.pvp.detail.record", { wins: s.wins, losses: s.losses })},{" "}
                  {percent(s.wins / Math.max(1, s.wins + s.losses), i18n.language)}
                </dd>
              </div>
            ))}
          </dl>
        </div>
        <Choices title={t("meta.pvp.detail.foods")} choices={d.foods} />
        <Choices title={t("meta.pvp.detail.potions")} choices={d.potions} />
        <Choices title={t("meta.pvp.detail.mounts")} choices={d.mounts} />
      </div>
      {grouping === "weapon" && d.sets.length > 0 && (
        <div>
          <h4 className="mb-2 text-[12.5px] font-medium text-fg-secondary">
            {t("meta.pvp.detail.sets")}
          </h4>
          <ul className="flex flex-col gap-2">
            {d.sets.map((set) => (
              <li key={set.key} className="flex flex-wrap items-center gap-3">
                <ItemStrip items={set.items} size={36} />
                <span className="tabular text-[13px] text-fg-secondary">
                  {t("meta.pvp.detail.record", { wins: set.wins, losses: set.losses })},{" "}
                  {percent(set.winRate, i18n.language)}
                </span>
                <Button size="sm" onClick={() => create(set.items)}>
                  <Plus />
                  {t("meta.createBuild")}
                </Button>
              </li>
            ))}
          </ul>
        </div>
      )}
      {grouping === "build" && (
        <div>
          <Button onClick={() => create(build.items)}>
            <Plus />
            {t("meta.createBuild")}
          </Button>
        </div>
      )}
    </div>
  );
}

// ----- Community guides -----

function Guides() {
  const { t, i18n } = useTranslation();
  const errorMessage = useErrorMessage();
  const guides = useMetaGuides();
  const refresh = useRefreshMetaGuides();
  const [text, setText] = useState("");
  const deferred = useDeferredValue(text);
  const [kind, setKind] = useState<GuideKind | "all">("all");
  const [activity, setActivity] = useState<string>("");
  const [role, setRole] = useState<string>("");
  const all = useMemo(() => guides.data?.guides ?? [], [guides.data]);
  const shown = useMemo(
    () =>
      filterGuides(all, {
        text: deferred,
        kind: kind === "all" ? null : kind,
        activity: activity || null,
        role: role || null,
      }),
    [all, deferred, kind, activity, role],
  );
  const onRefresh = () =>
    refresh.mutate(undefined, {
      onSuccess: (v) => toast.success(t("meta.guides.refreshed", { count: v.guides.length })),
      onError: (e) => toast.error(errorMessage(e)),
    });
  const refreshButton = (
    <Button
      variant={all.length ? "secondary" : "primary"}
      onClick={onRefresh}
      disabled={refresh.isPending}
    >
      <RefreshCw className={cn(refresh.isPending && "animate-spin")} />
      {refresh.isPending ? t("meta.guides.refreshing") : t("meta.guides.refresh")}
    </Button>
  );

  return (
    <>
      <Panel className="mb-4 p-5">
        <p className="max-w-[80ch] text-[13px] text-fg-secondary">{t("meta.guides.intro")}</p>
        <div className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2">
          {refreshButton}
          <p className="text-[12.5px] text-fg-muted">
            {[
              guides.data?.fetchedAt
                ? t("meta.guides.fetched", {
                    count: all.length,
                    age: formatAge(guides.data.fetchedAt, i18n.language) ?? "",
                  })
                : null,
              t("meta.guides.source"),
            ]
              .filter(Boolean)
              .join(". ")}
          </p>
        </div>
      </Panel>

      {guides.isLoading ? (
        <LoadingState />
      ) : guides.error ? (
        <ErrorState error={guides.error} onRetry={() => void guides.refetch()} />
      ) : all.length === 0 ? (
        <EmptyState
          icon={<BookOpen />}
          title={t("meta.guides.emptyTitle")}
          body={t("meta.guides.emptyBody")}
          action={refreshButton}
        />
      ) : (
        <>
          <div className="mb-4 grid gap-3 sm:grid-cols-2 xl:grid-cols-[minmax(220px,1.4fr)_auto_minmax(0,1fr)_minmax(0,1fr)] xl:items-end">
            <Field label={t("meta.guides.searchLabel")}>
              {(p) => (
                <div className="relative">
                  <Search
                    aria-hidden
                    className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-muted"
                  />
                  <Input
                    {...p}
                    type="search"
                    className="pl-9"
                    placeholder={t("meta.guides.searchPlaceholder")}
                    value={text}
                    onChange={(e) => setText(e.target.value)}
                  />
                </div>
              )}
            </Field>
            <SegmentedControl
              label={t("meta.guides.kind")}
              value={kind}
              onChange={setKind}
              options={[
                { value: "all", label: t("meta.guides.kinds.all") },
                { value: "pve", label: t("meta.guides.kinds.pve") },
                { value: "pvp", label: t("meta.guides.kinds.pvp") },
              ]}
            />
            <Field label={t("meta.guides.activity")}>
              {(p) => (
                <Select {...p} value={activity} onChange={(e) => setActivity(e.target.value)}>
                  <option value="">{t("meta.guides.allActivities")}</option>
                  {GUIDE_ACTIVITIES.map((a) => (
                    <option key={a} value={a}>
                      {t(`meta.guides.activities.${a}`)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label={t("meta.guides.role")}>
              {(p) => (
                <Select {...p} value={role} onChange={(e) => setRole(e.target.value)}>
                  <option value="">{t("meta.guides.allRoles")}</option>
                  {GUIDE_ROLES.map((r) => (
                    <option key={r} value={r}>
                      {t(`meta.guides.roles.${r}`)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          {shown.length === 0 ? (
            <EmptyState
              title={t("meta.guides.noResultTitle")}
              body={t("meta.guides.noResultBody")}
            />
          ) : (
            <ul className="grid gap-3 lg:grid-cols-2">
              {shown.map((g) => (
                <GuideCard key={g.pageId} guide={g} />
              ))}
            </ul>
          )}
        </>
      )}
    </>
  );
}

function isKnownKey<T extends string>(list: readonly T[], key: string): key is T {
  return (list as readonly string[]).includes(key);
}

function GuideCard({ guide }: { guide: MetaGuide }) {
  const { t, i18n } = useTranslation();
  const errorMessage = useErrorMessage();
  const openEditor = useOpenEditor();
  const [open, setOpen] = useState(false);
  const items = guideItems(guide);
  const stale = isStale(guide.updatedAt);
  const name = (ref: { name: string; item: MetaItem["item"] }) =>
    ref.item ? itemName(ref.item, i18n.language) : ref.name;
  const detailId = `guide-${guide.pageId}`;
  return (
    <li>
      <Panel className="flex h-full flex-col p-4">
        <div className="flex flex-wrap items-start gap-2">
          <h3 className="min-w-0 flex-1 text-[14.5px] font-medium text-fg">{guide.title}</h3>
          <Badge tone={guide.kind === "pve" ? "info" : "primary"}>
            {t(`meta.guides.kinds.${guide.kind}`)}
          </Badge>
        </div>
        <div className="mt-1.5 flex flex-wrap items-center gap-1.5">
          {guide.activities
            .filter((a) => isKnownKey(GUIDE_ACTIVITIES, a))
            .map((a) => (
              <Badge key={a}>
                {t(`meta.guides.activities.${a as (typeof GUIDE_ACTIVITIES)[number]}`)}
              </Badge>
            ))}
          {guide.roles
            .filter((r) => isKnownKey(GUIDE_ROLES, r))
            .map((r) => (
              <Badge key={r} tone="secondary">
                {t(`meta.guides.roles.${r as (typeof GUIDE_ROLES)[number]}`)}
              </Badge>
            ))}
        </div>
        <div className="mt-3">
          <ItemStrip items={items} />
        </div>
        <p className="mt-2 flex flex-wrap items-center gap-2 text-[12px] text-fg-muted">
          {t("meta.guides.updated", { age: formatAge(guide.updatedAt, i18n.language) ?? "" })}
          {stale && (
            <Badge tone="warning" title={t("meta.guides.staleHint")}>
              {t("meta.guides.stale")}
            </Badge>
          )}
        </p>
        {stale && <p className="sr-only">{t("meta.guides.staleHint")}</p>}
        {open && (
          <dl id={detailId} className="mt-3 flex flex-col gap-2 border-t border-line-subtle pt-3">
            {guide.slots.map((s) => (
              <div key={s.slot} className="grid grid-cols-[110px_1fr] gap-2 text-[13px]">
                <dt className="text-fg-muted">{t(`builds.slots.${s.slot}`)}</dt>
                <dd className="min-w-0">
                  <span className="text-fg">{name(s.item)}</span>
                  {!s.item.item && (
                    <span className="ml-1.5 text-[11.5px] text-warning">
                      {t("meta.guides.unknownItem")}
                    </span>
                  )}
                  {s.alternatives.length > 0 && (
                    <p className="text-[12px] text-fg-secondary">
                      {t("meta.guides.alternatives")} : {s.alternatives.map(name).join(", ")}
                    </p>
                  )}
                  {s.skills.length > 0 && (
                    <p className="text-[12px] text-fg-muted" title={t("meta.guides.skills")}>
                      {s.skills.join(", ")}
                    </p>
                  )}
                </dd>
              </div>
            ))}
          </dl>
        )}
        <div className="mt-auto flex flex-wrap gap-2 pt-3">
          <Button
            size="sm"
            variant="ghost"
            aria-expanded={open}
            aria-controls={detailId}
            onClick={() => setOpen(!open)}
          >
            {open ? t("meta.guides.hide") : t("meta.guides.show")}
          </Button>
          <Button
            size="sm"
            onClick={() =>
              openEditor({
                name: guide.title,
                content: guide.kind,
                draft: draftFromMeta(items),
              })
            }
          >
            <Plus />
            {t("meta.createBuild")}
          </Button>
          <Button
            size="sm"
            variant="ghost"
            onClick={() =>
              void openExternal(guide.url).catch((e: unknown) => toast.error(errorMessage(e)))
            }
          >
            <ExternalLink />
            {t("meta.guides.read")}
          </Button>
        </div>
      </Panel>
    </li>
  );
}
