import { useDeferredValue, useMemo, useState } from "react";
import { ArrowLeftRight, Download, Map as MapIcon, RefreshCw, Search, Star, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  AVOID_OPTIONS,
  ZONE_BIOMES,
  ZONE_PVPS,
  type Avoid,
  type MapZone,
  type Route,
  type WorldView,
  type ZonePvp,
} from "@/core/contracts";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { Panel, PanelHeader } from "@/components/ui/Panel";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { EmptyState, ErrorState, LoadingState } from "@/components/feedback/States";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { toast } from "@/core/stores/toast";
import { cn } from "@/core/utils/cn";
import { useDeleteFavorite, useImportWorld, useRoute, useSaveFavorite, useWorld } from "./api";
import { neighbours, project, routePairs, searchZones, viewBoxFor, type MapScope } from "./logic";

/** Fill of a zone dot: the game's colours, through the theme tokens. */
const ZONE_FILL: Record<ZonePvp, string> = {
  city: "fill-zone-city",
  safe: "fill-zone-safe",
  yellow: "fill-zone-yellow",
  red: "fill-zone-red",
  black: "fill-zone-black",
};

const ZONE_BG: Record<ZonePvp, string> = {
  city: "bg-zone-city",
  safe: "bg-zone-safe",
  yellow: "bg-zone-yellow",
  red: "bg-zone-red",
  black: "bg-zone-black ring-1 ring-zone-black-ring",
};

function isBiome(key: string | null): key is (typeof ZONE_BIOMES)[number] {
  return key !== null && (ZONE_BIOMES as readonly string[]).includes(key);
}

function ZoneDot({ pvp, className }: { pvp: ZonePvp; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-block size-2.5 shrink-0 rounded-full", ZONE_BG[pvp], className)}
    />
  );
}

/** "Zone rouge, T6, Forêt": what a zone is, in words. */
function useZoneFacts() {
  const { t } = useTranslation();
  return (z: Pick<MapZone, "pvp" | "tier" | "biome">) =>
    [
      t(`world.pvp.${z.pvp}`),
      z.tier !== null ? t("world.tier", { tier: z.tier }) : null,
      isBiome(z.biome) ? t(`world.biomes.${z.biome}`) : null,
    ]
      .filter(Boolean)
      .join(", ");
}

export function WorldPage() {
  const { t, i18n } = useTranslation();
  const errorMessage = useErrorMessage();
  const world = useWorld();
  const importWorld = useImportWorld();
  const onImport = () =>
    importWorld.mutate(undefined, {
      onSuccess: (v) => toast.success(t("world.imported", { count: v.zones.length })),
      onError: (e) => toast.error(errorMessage(e)),
    });
  const hasData = (world.data?.zones.length ?? 0) > 0;
  const importButton = (
    <Button
      variant={hasData ? "secondary" : "primary"}
      onClick={onImport}
      disabled={importWorld.isPending}
    >
      {importWorld.isPending ? (
        <RefreshCw className="animate-spin" />
      ) : hasData ? (
        <RefreshCw />
      ) : (
        <Download />
      )}
      {importWorld.isPending
        ? t("world.importing")
        : hasData
          ? t("world.update")
          : t("world.import")}
    </Button>
  );

  return (
    <Page>
      <PageHeader title={t("world.title")} subtitle={t("world.subtitle")} actions={importButton} />
      {world.isLoading ? (
        <LoadingState />
      ) : world.error ? (
        <ErrorState error={world.error} onRetry={() => void world.refetch()} />
      ) : !world.data || !hasData ? (
        <EmptyState
          icon={<MapIcon />}
          title={t("world.emptyTitle")}
          body={t("world.emptyBody")}
          action={importButton}
        />
      ) : (
        <>
          <WorldExplorer view={world.data} />
          <p className="mt-4 text-[12.5px] text-fg-muted">
            {t("world.source")}{" "}
            {world.data.importedAt &&
              t("world.importedAt", {
                date: new Intl.DateTimeFormat(i18n.language, { dateStyle: "medium" }).format(
                  new Date(world.data.importedAt),
                ),
              })}
          </p>
        </>
      )}
    </Page>
  );
}

function WorldExplorer({ view }: { view: WorldView }) {
  const [scope, setScope] = useState<MapScope>("royal");
  const [selected, setSelected] = useState<string | null>(null);
  const [from, setFrom] = useState<string | null>(null);
  const [to, setTo] = useState<string | null>(null);
  const [avoid, setAvoid] = useState<Avoid>("lethal");
  const route = useRoute(from, to, avoid);
  const byId = useMemo(() => new Map(view.zones.map((z) => [z.zoneId, z])), [view.zones]);
  const select = (id: string) => {
    setSelected(id);
    const zone = byId.get(id);
    if (zone && scope !== "all" && zone.region !== scope) setScope(zone.region);
  };

  return (
    <div className="grid items-start gap-5 xl:grid-cols-[minmax(0,1fr)_360px]">
      <WorldMap
        view={view}
        scope={scope}
        onScope={setScope}
        selected={selected}
        onSelect={select}
        route={route.data ?? null}
        favorites={new Set(view.favorites.map((f) => f.zoneId))}
      />
      <div className="flex flex-col gap-4">
        <ZoneSearch zones={view.zones} onSelect={select} />
        {selected && byId.get(selected) ? (
          <ZoneCard
            key={selected}
            zone={byId.get(selected) as MapZone}
            view={view}
            onSelect={select}
            onFrom={() => setFrom(selected)}
            onTo={() => setTo(selected)}
          />
        ) : null}
        <RoutePanel
          from={from ? (byId.get(from) ?? null) : null}
          to={to ? (byId.get(to) ?? null) : null}
          avoid={avoid}
          onAvoid={setAvoid}
          onSwap={() => {
            setFrom(to);
            setTo(from);
          }}
          onClear={() => {
            setFrom(null);
            setTo(null);
          }}
          route={route.data}
          loading={route.isFetching}
          error={route.error}
          onSelect={select}
        />
        <Favorites view={view} onSelect={select} />
      </div>
    </div>
  );
}

function WorldMap({
  view,
  scope,
  onScope,
  selected,
  onSelect,
  route,
  favorites,
}: {
  view: WorldView;
  scope: MapScope;
  onScope: (scope: MapScope) => void;
  selected: string | null;
  onSelect: (id: string) => void;
  route: Route | null;
  favorites: Set<string>;
}) {
  const { t } = useTranslation();
  const facts = useZoneFacts();
  const box = viewBoxFor(view.zones, scope);
  const shown = view.zones.filter((z) => scope === "all" || z.region === scope);
  const position = useMemo(
    () => new Map(view.zones.map((z) => [z.zoneId, project(z)])),
    [view.zones],
  );
  const routeIds = route?.steps.map((s) => s.zoneId) ?? [];
  const onRoute = new Set(routeIds);
  // Dots and labels keep the same size whatever the frame.
  const unit = box ? Math.max(box.width, box.height) / 640 : 1;

  return (
    <Panel className="p-4">
      <div className="mb-3 flex flex-wrap items-center gap-3">
        <SegmentedControl
          label={t("world.scope")}
          value={scope}
          onChange={onScope}
          options={(["royal", "outlands", "all"] as const).map((s) => ({
            value: s,
            label: t(`world.scopes.${s}`),
          }))}
        />
        <ul aria-label={t("world.legend")} className="flex flex-wrap gap-x-3 gap-y-1">
          {ZONE_PVPS.map((p) => (
            <li
              key={p}
              className="flex items-center gap-1.5 text-[12px] text-fg-secondary"
              title={t(`world.pvpHint.${p}`)}
            >
              <ZoneDot pvp={p} />
              {t(`world.pvp.${p}`)}
            </li>
          ))}
        </ul>
      </div>
      {box && (
        <svg
          role="img"
          aria-label={t("world.mapLabel", {
            scope: t(`world.scopes.${scope}`),
            count: shown.length,
          })}
          viewBox={`${box.x} ${box.y} ${box.width} ${box.height}`}
          className="block max-h-[72vh] w-full rounded-control bg-bg/60"
          preserveAspectRatio="xMidYMid meet"
        >
          <g className="stroke-zone-link" strokeWidth={0.8 * unit}>
            {view.links.map((l) => {
              const a = position.get(l.a);
              const b = position.get(l.b);
              if (!a || !b) return null;
              return (
                <line
                  key={`${l.a}-${l.b}`}
                  x1={a.x}
                  y1={a.y}
                  x2={b.x}
                  y2={b.y}
                  strokeDasharray={l.kind === "portal" ? `${3 * unit} ${3 * unit}` : undefined}
                />
              );
            })}
          </g>
          {route && (
            <g className="stroke-primary" strokeWidth={2.6 * unit} strokeLinecap="round">
              {routePairs(routeIds).map(([a, b]) => {
                const p = position.get(a);
                const q = position.get(b);
                return p && q ? (
                  <line key={`${a}-${b}`} x1={p.x} y1={p.y} x2={q.x} y2={q.y} />
                ) : null;
              })}
            </g>
          )}
          <g>
            {shown.map((z) => {
              const p = position.get(z.zoneId);
              if (!p) return null;
              const isSelected = z.zoneId === selected;
              const r = (z.pvp === "city" ? 5 : 3.6) * unit;
              return (
                <g key={z.zoneId} className="cursor-pointer" onClick={() => onSelect(z.zoneId)}>
                  <title>{`${z.name} — ${facts(z)}`}</title>
                  {/* Larger invisible target than the dot. */}
                  <circle cx={p.x} cy={p.y} r={r * 2} className="fill-transparent" />
                  <circle
                    cx={p.x}
                    cy={p.y}
                    r={r}
                    className={cn(
                      ZONE_FILL[z.pvp],
                      z.pvp === "black" ? "stroke-zone-black-ring" : "stroke-bg",
                      onRoute.has(z.zoneId) && "stroke-primary",
                    )}
                    strokeWidth={(onRoute.has(z.zoneId) ? 1.6 : 0.8) * unit}
                  />
                  {isSelected && (
                    <circle
                      cx={p.x}
                      cy={p.y}
                      r={r + 3.5 * unit}
                      className="fill-none stroke-fg"
                      strokeWidth={1.4 * unit}
                    />
                  )}
                  {favorites.has(z.zoneId) && (
                    <circle cx={p.x + r} cy={p.y - r} r={1.6 * unit} className="fill-secondary" />
                  )}
                  {(z.pvp === "city" || isSelected) && (
                    <text
                      x={p.x}
                      y={p.y - r - 3 * unit}
                      textAnchor="middle"
                      className="pointer-events-none fill-fg"
                      fontSize={9 * unit}
                    >
                      {z.name}
                    </text>
                  )}
                </g>
              );
            })}
          </g>
        </svg>
      )}
    </Panel>
  );
}

function ZoneSearch({ zones, onSelect }: { zones: MapZone[]; onSelect: (id: string) => void }) {
  const { t } = useTranslation();
  const facts = useZoneFacts();
  const [text, setText] = useState("");
  const deferred = useDeferredValue(text);
  const hits = useMemo(() => searchZones(zones, deferred), [zones, deferred]);
  return (
    <Panel className="p-4">
      <Field label={t("world.searchLabel")}>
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
              placeholder={t("world.searchPlaceholder")}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
        )}
      </Field>
      {deferred.trim() &&
        (hits.length === 0 ? (
          <p className="mt-2 text-[13px] text-fg-muted">{t("world.noMatch")}</p>
        ) : (
          <ul className="mt-2 flex flex-col">
            {hits.map((z) => (
              <li key={z.zoneId}>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-control px-2 py-1.5 text-left text-[13px] hover:bg-surface-hover"
                  onClick={() => {
                    onSelect(z.zoneId);
                    setText("");
                  }}
                >
                  <ZoneDot pvp={z.pvp} />
                  <span className="min-w-0 flex-1 truncate text-fg">{z.name}</span>
                  <span className="shrink-0 text-[12px] text-fg-muted">{facts(z)}</span>
                </button>
              </li>
            ))}
          </ul>
        ))}
    </Panel>
  );
}

function ZoneCard({
  zone,
  view,
  onSelect,
  onFrom,
  onTo,
}: {
  zone: MapZone;
  view: WorldView;
  onSelect: (id: string) => void;
  onFrom: () => void;
  onTo: () => void;
}) {
  const { t } = useTranslation();
  const errorMessage = useErrorMessage();
  const facts = useZoneFacts();
  const favorite = view.favorites.find((f) => f.zoneId === zone.zoneId);
  const save = useSaveFavorite();
  const remove = useDeleteFavorite();
  const [note, setNote] = useState(favorite?.note ?? "");
  const near = neighbours(zone.zoneId, view.zones, view.links);
  const onError = (e: unknown) => toast.error(errorMessage(e));

  return (
    <Panel className="p-4">
      <div className="flex items-start gap-2">
        <div className="min-w-0 flex-1">
          <h2 className="font-display text-[18px] text-fg">{zone.name}</h2>
          <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-fg-secondary">
            <ZoneDot pvp={zone.pvp} />
            {facts(zone)}
          </p>
        </div>
        <Button
          size="icon"
          variant="ghost"
          aria-pressed={Boolean(favorite)}
          aria-label={favorite ? t("world.favorite.remove") : t("world.favorite.add")}
          title={favorite ? t("world.favorite.remove") : t("world.favorite.add")}
          onClick={() =>
            favorite
              ? remove.mutate(zone.zoneId, {
                  onSuccess: () => toast.success(t("world.favorite.removed")),
                  onError,
                })
              : save.mutate(
                  { zoneId: zone.zoneId, note: "" },
                  { onSuccess: () => toast.success(t("world.favorite.saved")), onError },
                )
          }
        >
          <Star className={cn(favorite && "fill-secondary text-secondary")} />
        </Button>
      </div>
      <p className="mt-2 text-[12.5px] text-fg-muted">{t(`world.pvpHint.${zone.pvp}`)}</p>
      <div className="mt-2 flex flex-wrap gap-1.5">
        <Badge>{t(`world.regions.${zone.region}`)}</Badge>
        <Badge>
          {zone.dungeons > 0
            ? t("world.zone.dungeons", { count: zone.dungeons })
            : t("world.zone.noDungeon")}
        </Badge>
      </div>
      <div className="mt-3 flex flex-wrap gap-2">
        <Button size="sm" onClick={onFrom}>
          {t("world.zone.from")}
        </Button>
        <Button size="sm" onClick={onTo}>
          {t("world.zone.to")}
        </Button>
      </div>
      {favorite && (
        <form
          className="mt-3 flex flex-col gap-2"
          onSubmit={(e) => {
            e.preventDefault();
            save.mutate(
              { zoneId: zone.zoneId, note },
              { onSuccess: () => toast.success(t("world.favorite.saved")), onError },
            );
          }}
        >
          <Field label={t("world.favorite.note")}>
            {(p) => (
              <Textarea
                {...p}
                rows={2}
                maxLength={500}
                placeholder={t("world.favorite.notePlaceholder")}
                value={note}
                onChange={(e) => setNote(e.target.value)}
              />
            )}
          </Field>
          <div>
            <Button size="sm" type="submit" disabled={save.isPending || note === favorite.note}>
              {t("world.favorite.save")}
            </Button>
          </div>
        </form>
      )}
      {near.length > 0 && (
        <div className="mt-3">
          <h3 className="mb-1.5 text-[12.5px] font-medium text-fg-secondary">
            {t("world.zone.neighbours")}
          </h3>
          <ul className="flex flex-col">
            {near.map(({ zone: n, kind }) => (
              <li key={n.zoneId}>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-control px-2 py-1 text-left text-[13px] hover:bg-surface-hover"
                  onClick={() => onSelect(n.zoneId)}
                >
                  <ZoneDot pvp={n.pvp} />
                  <span className="min-w-0 flex-1 truncate text-fg">{n.name}</span>
                  <span className="shrink-0 text-[12px] text-fg-muted">
                    {kind === "portal" ? t("world.zone.portal") : facts(n)}
                  </span>
                </button>
              </li>
            ))}
          </ul>
        </div>
      )}
    </Panel>
  );
}

function RoutePanel({
  from,
  to,
  avoid,
  onAvoid,
  onSwap,
  onClear,
  route,
  loading,
  error,
  onSelect,
}: {
  from: MapZone | null;
  to: MapZone | null;
  avoid: Avoid;
  onAvoid: (avoid: Avoid) => void;
  onSwap: () => void;
  onClear: () => void;
  route: Route | null | undefined;
  loading: boolean;
  error: unknown;
  onSelect: (id: string) => void;
}) {
  const { t } = useTranslation();
  const facts = useZoneFacts();
  const avoided = (r: Route) =>
    avoid === "lethal" ? r.redZones + r.blackZones : avoid === "black" ? r.blackZones : 0;
  const end = (label: string, zone: MapZone | null) => (
    <div className="min-w-0">
      <p className="text-[12px] text-fg-muted">{label}</p>
      {zone ? (
        <button
          type="button"
          className="flex max-w-full items-center gap-1.5 text-[13.5px] text-fg hover:underline"
          onClick={() => onSelect(zone.zoneId)}
        >
          <ZoneDot pvp={zone.pvp} />
          <span className="truncate">{zone.name}</span>
        </button>
      ) : (
        <p className="text-[13px] text-fg-muted">{t("world.route.unset")}</p>
      )}
    </div>
  );

  return (
    <Panel className="p-4">
      <PanelHeader
        className="mb-3 p-0"
        title={t("world.route.title")}
        actions={
          (from || to) && (
            <div className="flex gap-1">
              <Button
                size="sm"
                variant="ghost"
                onClick={onSwap}
                aria-label={t("world.route.swap")}
                title={t("world.route.swap")}
              >
                <ArrowLeftRight />
              </Button>
              <Button
                size="sm"
                variant="ghost"
                onClick={onClear}
                aria-label={t("world.route.clear")}
                title={t("world.route.clear")}
              >
                <X />
              </Button>
            </div>
          )
        }
      />
      <div className="grid grid-cols-2 gap-3">
        {end(t("world.route.from"), from)}
        {end(t("world.route.to"), to)}
      </div>
      <div className="mt-3">
        <p className="mb-1.5 text-[12px] text-fg-muted">{t("world.route.avoid")}</p>
        <SegmentedControl
          label={t("world.route.avoid")}
          value={avoid}
          onChange={onAvoid}
          options={AVOID_OPTIONS.map((a) => ({ value: a, label: t(`world.route.avoids.${a}`) }))}
        />
      </div>
      {!from || !to ? (
        <p className="mt-3 text-[12.5px] text-fg-muted">{t("world.route.hint")}</p>
      ) : error ? (
        <ErrorState error={error} className="mt-3" />
      ) : loading && route === undefined ? (
        <LoadingState className="mt-3" />
      ) : route === null ? (
        <p role="status" className="mt-3 text-[13px] text-fg-secondary">
          {t("world.route.none")}
        </p>
      ) : route ? (
        <div className="mt-3" role="status">
          <p className="text-[13px] text-fg">
            {t("world.route.jumps", { count: route.jumps })},{" "}
            {route.redZones + route.blackZones === 0
              ? t("world.route.safe")
              : t("world.route.danger", { red: route.redZones, black: route.blackZones })}
          </p>
          {avoided(route) > 0 && (
            <p className="mt-1 text-[12.5px] text-warning">{t("world.route.unavoidable")}</p>
          )}
          <ol className="mt-2 flex flex-col">
            {route.steps.map((s, i) => (
              <li key={s.zoneId}>
                <button
                  type="button"
                  className="flex w-full items-center gap-2 rounded-control px-2 py-1 text-left text-[13px] hover:bg-surface-hover"
                  onClick={() => onSelect(s.zoneId)}
                >
                  <span className="tabular w-5 shrink-0 text-right text-[12px] text-fg-muted">
                    {i + 1}
                  </span>
                  <ZoneDot pvp={s.pvp} />
                  <span className="min-w-0 flex-1 truncate text-fg">{s.name}</span>
                  <span className="shrink-0 text-[12px] text-fg-muted">
                    {s.via === "portal" ? t("world.route.viaPortal") : facts({ ...s, biome: null })}
                  </span>
                </button>
              </li>
            ))}
          </ol>
          <p className="mt-2 text-[12px] text-fg-muted">{t("world.route.avalonNote")}</p>
        </div>
      ) : null}
    </Panel>
  );
}

function Favorites({ view, onSelect }: { view: WorldView; onSelect: (id: string) => void }) {
  const { t } = useTranslation();
  const facts = useZoneFacts();
  const byId = new Map(view.zones.map((z) => [z.zoneId, z]));
  return (
    <Panel className="p-4">
      <PanelHeader className="mb-2 p-0" title={t("world.favorite.title")} icon={<Star />} />
      {view.favorites.length === 0 ? (
        <p className="text-[13px] text-fg-muted">{t("world.favorite.empty")}</p>
      ) : (
        <ul className="flex flex-col">
          {view.favorites.map((f) => {
            const zone = byId.get(f.zoneId);
            return (
              <li key={f.zoneId}>
                {zone ? (
                  <button
                    type="button"
                    className="flex w-full flex-col rounded-control px-2 py-1.5 text-left hover:bg-surface-hover"
                    onClick={() => onSelect(zone.zoneId)}
                  >
                    <span className="flex items-center gap-2 text-[13px] text-fg">
                      <ZoneDot pvp={zone.pvp} />
                      <span className="min-w-0 flex-1 truncate">{zone.name}</span>
                      <span className="shrink-0 text-[12px] text-fg-muted">{facts(zone)}</span>
                    </span>
                    {f.note && (
                      <span className="mt-0.5 pl-4.5 text-[12px] text-fg-secondary">{f.note}</span>
                    )}
                  </button>
                ) : (
                  <p className="px-2 py-1.5 text-[12.5px] text-fg-muted">
                    {f.zoneId}, {t("world.favorite.missing")}
                  </p>
                )}
              </li>
            );
          })}
        </ul>
      )}
    </Panel>
  );
}
