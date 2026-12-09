import { useCallback, useMemo, useState } from "react";
import { ArrowLeft, Hammer, RefreshCw, Search, Store } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useNavigate, useParams } from "react-router";
import {
  MARKET_LOCATIONS,
  type CraftingView,
  type MarketLocation,
  type MarketPrice,
  type RecipeView,
} from "@/core/contracts";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";
import { Panel, PanelHeader } from "@/components/ui/Panel";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Switch } from "@/components/ui/Switch";
import { EmptyState, ErrorState, LoadingState } from "@/components/feedback/States";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { toAppError } from "@/core/ipc/invoke";
import { toast } from "@/core/stores/toast";
import { formatNumber } from "@/core/utils/format";
import { CatalogGate } from "@/modules/builds/CatalogGate";
import { useCatalogStatus, useDefaultMarketRegion, useItemSearch } from "@/modules/market/api";
import { formatAge } from "@/modules/market/freshness";
import { ItemIcon } from "@/modules/market/ItemIcon";
import { itemName, lastRetrieved, tierLabel } from "@/modules/market/items";
import { useAutoRefresh } from "@/modules/market/useAutoRefresh";
import { useSettings } from "@/modules/settings/api";
import { useCrafting, usePricesMany, useRefreshPricesMany } from "./api";
import {
  BONUS_PRESETS,
  cheapestSellOrder,
  focusValue,
  outputPrice,
  PRODUCTION_BONUS,
  presetBonus,
  simulate,
  type BonusPreset,
  type CraftInput,
  type OutputMode,
} from "./logic";

const BEST = "best";

/** A formatted number, never null (inputs are always numbers here). */
function fmt(n: number, language: string, fractionDigits = 0): string {
  return formatNumber(n, language, fractionDigits) ?? "";
}

/** "12 345", or the "unknown" label: a missing value is never shown as 0. */
function useMoney() {
  const { t, i18n } = useTranslation();
  return (n: number | null, digits = 0) =>
    n === null ? (
      <span className="text-fg-muted">{t("common.noData")}</span>
    ) : (
      fmt(n, i18n.language, digits)
    );
}

function ItemSearchPanel() {
  const { t, i18n } = useTranslation();
  const navigate = useNavigate();
  const [text, setText] = useState("");
  const query = text.trim();
  const results = useItemSearch(query, null, null, query.length >= 2);
  return (
    <Panel className="p-5">
      <Field label={t("crafting.searchLabel")}>
        {(p) => (
          <div className="relative">
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-muted"
            />
            <Input
              {...p}
              className="pl-9"
              value={text}
              placeholder={t("crafting.searchPlaceholder")}
              onChange={(e) => setText(e.target.value)}
              autoFocus
            />
          </div>
        )}
      </Field>
      {query.length >= 2 && (
        <ul aria-label={t("crafting.results")} className="mt-3 flex flex-col">
          {(results.data ?? []).slice(0, 30).map((item) => (
            <li key={item.itemId}>
              <button
                type="button"
                onClick={() => void navigate(`/crafting/${encodeURIComponent(item.itemId)}`)}
                className="flex w-full items-center gap-3 rounded-control px-2 py-1.5 text-left hover:bg-surface-hover"
              >
                <ItemIcon itemId={item.itemId} size={32} />
                {tierLabel(item) && (
                  <span className="tabular w-8 font-display text-secondary">{tierLabel(item)}</span>
                )}
                <span className="flex-1 text-sm text-fg">{itemName(item, i18n.language)}</span>
                <span className="text-[11.5px] text-fg-muted">{item.itemId}</span>
              </button>
            </li>
          ))}
        </ul>
      )}
    </Panel>
  );
}

function Simulator({ view }: { view: CraftingView }) {
  const { t, i18n } = useTranslation();
  const money = useMoney();
  const errorMessage = useErrorMessage();
  const settings = useSettings();
  const region = useDefaultMarketRegion();
  const fees = settings.data?.marketFees ?? null;

  const [variant, setVariant] = useState(0);
  const [craftsText, setCraftsText] = useState("10");
  const [preset, setPreset] = useState<BonusPreset>("royal");
  const [customText, setCustomText] = useState(String(PRODUCTION_BONUS.base));
  const [useFocus, setUseFocus] = useState(false);
  const [buyCity, setBuyCity] = useState<string>(BEST);
  const [sellCity, setSellCity] = useState<string>(BEST);
  const [saleMode, setSaleMode] = useState<OutputMode>("order");
  const [premium, setPremium] = useState<boolean | null>(null);
  const [stationText, setStationText] = useState("");

  const recipe: RecipeView | undefined = view.recipes[variant] ?? view.recipes[0];
  const itemIds = useMemo(
    () =>
      recipe
        ? [view.item.itemId, ...new Set(recipe.ingredients.map((i) => i.itemId))]
        : [view.item.itemId],
    [recipe, view.item.itemId],
  );
  const prices = usePricesMany(itemIds, region);
  const refresh = useRefreshPricesMany();
  const { mutate } = refresh;
  const all = useMemo(() => (prices.data ?? []).flatMap((p) => p.prices), [prices.data]);
  useAutoRefresh(
    region ? `craft:${region}:${itemIds.join(",")}` : null,
    prices.data ? lastRetrieved(all) : undefined,
    prices.data !== undefined,
    useCallback(() => region && mutate({ itemIds, region }), [mutate, itemIds, region]),
  );

  if (!recipe) {
    return (
      <EmptyState
        icon={<Hammer />}
        title={t("crafting.notCraftableTitle")}
        body={t("crafting.notCraftableBody")}
      />
    );
  }

  const pricesOf = (id: string): MarketPrice[] =>
    prices.data?.find((p) => p.itemId === id)?.prices ?? [];
  const crafts = Math.max(0, Math.floor(Number(craftsText.replace(/\s/gu, "")) || 0));
  const baseBonus = presetBonus(preset, Number(customText.replace(",", ".")));
  const bonusPct = baseBonus + (useFocus ? PRODUCTION_BONUS.focus : 0);
  const station = stationText.trim() === "" ? null : Number(stationText.replace(",", "."));

  const output = pricesOf(view.item.itemId);
  let saleCity: MarketLocation | null = null;
  let salePrice: number | null = null;
  for (const city of MARKET_LOCATIONS) {
    if (sellCity !== BEST && city !== sellCity) continue;
    const price = outputPrice(output, city, saleMode);
    if (price !== null && (salePrice === null || price > salePrice)) {
      salePrice = price;
      saleCity = city;
    }
  }

  const input: CraftInput | null = fees && {
    recipe,
    crafts,
    bonusPct,
    unitPrice: (id) =>
      cheapestSellOrder(pricesOf(id), buyCity === BEST ? null : buyCity)?.sellPriceMin ?? null,
    salePrice,
    saleMode,
    premium: premium ?? fees.premium,
    fees,
    stationFeePer100: station !== null && Number.isFinite(station) && station >= 0 ? station : null,
  };
  const result = input && simulate(input);
  const focus = input && focusValue({ ...input, bonusPct: baseBonus });
  const retrieved = lastRetrieved(all);

  return (
    <>
      {view.recipes.length > 1 && (
        <SegmentedControl
          className="mb-5 max-w-md"
          label={t("crafting.recipe")}
          value={String(variant)}
          onChange={(v) => setVariant(Number(v))}
          options={view.recipes.map((_, i) => ({
            value: String(i),
            label: t("crafting.recipeN", { n: i + 1 }),
          }))}
        />
      )}

      <div className="grid grid-cols-1 items-start gap-5 xl:grid-cols-[minmax(0,1fr)_380px]">
        <div className="flex min-w-0 flex-col gap-5">
          <Panel className="pb-3">
            <PanelHeader
              icon={<Store />}
              title={t("crafting.resources")}
              actions={
                <Button
                  size="sm"
                  variant="ghost"
                  disabled={!region || refresh.isPending}
                  onClick={() =>
                    region &&
                    mutate({ itemIds, region }, { onError: (e) => toast.error(errorMessage(e)) })
                  }
                >
                  <RefreshCw
                    className={refresh.isPending ? "animate-spin motion-reduce:animate-none" : ""}
                  />
                  {t("crafting.refresh")}
                </Button>
              }
            />
            <table className="w-full border-collapse text-[13px]">
              <thead>
                <tr className="text-left text-[12px] text-fg-muted">
                  <th scope="col" className="px-5 pb-2 font-medium">
                    {t("crafting.ingredient")}
                  </th>
                  <th scope="col" className="px-3 pb-2 text-right font-medium">
                    {t("crafting.needed")}
                  </th>
                  <th scope="col" className="px-3 pb-2 text-right font-medium">
                    {t("crafting.returned")}
                  </th>
                  <th scope="col" className="px-3 pb-2 text-right font-medium">
                    {t("crafting.toBuy")}
                  </th>
                  <th scope="col" className="px-3 pb-2 text-right font-medium">
                    {t("crafting.unitPrice")}
                  </th>
                  <th scope="col" className="px-5 pb-2 text-right font-medium">
                    {t("crafting.cost")}
                  </th>
                </tr>
              </thead>
              <tbody>
                {result?.lines.map((line) => (
                  <tr key={line.itemId} className="border-t border-line-subtle">
                    <th scope="row" className="px-5 py-2 text-left font-normal">
                      <span className="flex items-center gap-2.5">
                        <ItemIcon itemId={line.itemId} size={32} />
                        <span className="min-w-0">
                          <span className="block text-fg">
                            {line.item ? itemName(line.item, i18n.language) : line.itemId}
                          </span>
                          {!line.returnable && (
                            <span className="block text-[11.5px] text-fg-muted">
                              {t("crafting.notReturned")}
                            </span>
                          )}
                        </span>
                      </span>
                    </th>
                    <td className="tabular px-3 py-2 text-right text-fg-secondary">
                      {money(line.total)}
                    </td>
                    <td className="tabular px-3 py-2 text-right text-success">
                      {line.returned > 0 ? `−${fmt(line.returned, i18n.language, 1)}` : "—"}
                    </td>
                    <td className="tabular px-3 py-2 text-right text-fg">{money(line.toBuy, 1)}</td>
                    <td className="tabular px-3 py-2 text-right">{money(line.unitPrice)}</td>
                    <td className="tabular px-5 py-2 text-right text-fg">{money(line.cost)}</td>
                  </tr>
                ))}
              </tbody>
            </table>
            <p className="px-5 pt-3 text-[12px] text-fg-muted">
              {retrieved
                ? t("crafting.pricesAge", { age: formatAge(retrieved, i18n.language) ?? "" })
                : t("crafting.pricesNone")}
            </p>
          </Panel>

          <Panel className="px-5 py-4">
            <h2 className="text-[13px] font-semibold text-fg-secondary">{t("crafting.result")}</h2>
            {!result ? (
              <LoadingState />
            ) : (
              <dl className="mt-3 grid grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-3">
                <Figure label={t("crafting.materials")}>
                  {money(result.materialsCost)}
                  {result.missingPrices > 0 && (
                    <span className="block text-[11.5px] text-warning">
                      {t("crafting.missingPrices", { count: result.missingPrices })}
                    </span>
                  )}
                </Figure>
                <Figure label={t("crafting.stationFee")}>
                  {result.stationFee === null ? (
                    <span className="text-[13px] text-fg-muted">
                      {t("crafting.stationUnknown")}
                    </span>
                  ) : (
                    money(result.stationFee)
                  )}
                </Figure>
                <Figure label={t("crafting.produced")}>{money(result.produced)}</Figure>
                <Figure label={t("crafting.sale")}>
                  {money(result.grossSale)}
                  {saleCity && (
                    <span className="block text-[11.5px] text-fg-muted">
                      {t(`locations.${saleCity}`)}
                    </span>
                  )}
                </Figure>
                <Figure label={t("crafting.taxes")}>
                  {money(result.grossSale === null ? null : result.setupFee + result.salesTax)}
                </Figure>
                <Figure label={t("crafting.profit")} strong>
                  {result.profit === null ? (
                    money(null)
                  ) : (
                    <span className={result.profit >= 0 ? "text-success" : "text-danger"}>
                      {result.profit < 0 ? "−" : ""}
                      {fmt(Math.round(Math.abs(result.profit)), i18n.language)}
                    </span>
                  )}
                  {result.profitPerItem !== null && (
                    <span className="block text-[11.5px] text-fg-muted">
                      {t("crafting.perItem", {
                        value: fmt(Math.round(result.profitPerItem), i18n.language),
                      })}
                    </span>
                  )}
                </Figure>
              </dl>
            )}
            {focus && (
              <p className="mt-4 rounded-control border border-info/25 bg-info-soft px-3 py-2 text-[13px] text-fg">
                {t("crafting.focusValue", {
                  extra: fmt(Math.round(focus.extraProfit), i18n.language),
                  focus: fmt(focus.focusUsed, i18n.language),
                  perPoint: fmt(focus.perPoint, i18n.language, 2),
                })}
              </p>
            )}
          </Panel>
        </div>

        <Panel className="flex flex-col gap-4 px-5 py-4">
          <h2 className="text-[13px] font-semibold text-fg-secondary">{t("crafting.settings")}</h2>
          <Field
            label={t("crafting.crafts")}
            hint={t("crafting.craftsHint", { amount: recipe.amount })}
          >
            {(p) => (
              <Input
                {...p}
                inputMode="numeric"
                value={craftsText}
                onChange={(e) => setCraftsText(e.target.value)}
              />
            )}
          </Field>
          <Field label={t("crafting.place")}>
            {(p) => (
              <Select
                {...p}
                value={preset}
                onChange={(e) => setPreset(e.target.value as BonusPreset)}
              >
                {BONUS_PRESETS.map((key) => (
                  <option key={key} value={key}>
                    {t(`crafting.presets.${key}`)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          {preset === "custom" && (
            <Field label={t("crafting.customBonus")}>
              {(p) => (
                <Input
                  {...p}
                  inputMode="decimal"
                  value={customText}
                  onChange={(e) => setCustomText(e.target.value)}
                />
              )}
            </Field>
          )}
          <label className="flex items-center justify-between gap-3 text-sm text-fg">
            <span>
              {t("crafting.useFocus")}
              {recipe.focus !== null && (
                <span className="block text-[12px] text-fg-muted">
                  {t("crafting.focusCost", {
                    focus: fmt(recipe.focus * crafts, i18n.language),
                  })}
                </span>
              )}
            </span>
            <Switch
              checked={useFocus}
              onCheckedChange={setUseFocus}
              aria-label={t("crafting.useFocus")}
            />
          </label>
          <p className="rounded-control bg-surface-raised px-3 py-2 text-[13px] text-fg">
            {t("crafting.returnRate", {
              rate: fmt((result?.returnRate ?? 0) * 100, i18n.language, 1),
              bonus: fmt(bonusPct, i18n.language),
            })}
          </p>
          <Field label={t("crafting.buyCity")}>
            {(p) => (
              <Select {...p} value={buyCity} onChange={(e) => setBuyCity(e.target.value)}>
                <option value={BEST}>{t("crafting.cheapestCity")}</option>
                {MARKET_LOCATIONS.filter((c) => c !== "black_market").map((c) => (
                  <option key={c} value={c}>
                    {t(`locations.${c}`)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <Field label={t("crafting.sellCity")}>
            {(p) => (
              <Select {...p} value={sellCity} onChange={(e) => setSellCity(e.target.value)}>
                <option value={BEST}>{t("crafting.bestCity")}</option>
                {MARKET_LOCATIONS.map((c) => (
                  <option key={c} value={c}>
                    {t(`locations.${c}`)}
                  </option>
                ))}
              </Select>
            )}
          </Field>
          <SegmentedControl
            label={t("crafting.saleMode")}
            value={saleMode}
            onChange={setSaleMode}
            options={[
              { value: "order", label: t("crafting.saleOrder") },
              { value: "instant", label: t("crafting.saleInstant") },
            ]}
          />
          <label className="flex items-center justify-between gap-3 text-sm text-fg">
            {t("crafting.premium")}
            <Switch
              checked={premium ?? fees?.premium ?? true}
              onCheckedChange={setPremium}
              aria-label={t("crafting.premium")}
            />
          </label>
          <Field label={t("crafting.station")} hint={t("crafting.stationHint")} optional>
            {(p) => (
              <Input
                {...p}
                inputMode="decimal"
                value={stationText}
                onChange={(e) => setStationText(e.target.value)}
              />
            )}
          </Field>
          <p className="text-[12px] leading-relaxed text-fg-muted">{t("crafting.sources")}</p>
        </Panel>
      </div>
    </>
  );
}

function Figure({
  label,
  children,
  strong = false,
}: {
  label: string;
  children: React.ReactNode;
  strong?: boolean;
}) {
  return (
    <div className="min-w-0">
      <dt className="text-[12px] text-fg-muted">{label}</dt>
      <dd
        className={
          strong ? "tabular font-display text-[22px] leading-tight" : "tabular text-[15px] text-fg"
        }
      >
        {children}
      </dd>
    </div>
  );
}

function ItemCrafting({ itemId }: { itemId: string }) {
  const { t, i18n } = useTranslation();
  const view = useCrafting(itemId);
  if (view.isLoading) return <LoadingState />;
  if (view.error) {
    return toAppError(view.error).code === "not_found" ? (
      <EmptyState
        icon={<Hammer />}
        title={t("crafting.unknownTitle")}
        body={t("crafting.unknownBody")}
      />
    ) : (
      <ErrorState error={view.error} onRetry={() => void view.refetch()} />
    );
  }
  if (!view.data) return null;
  const item = view.data.item;
  return (
    <>
      <header className="flex flex-wrap items-center gap-x-5 gap-y-3 pb-6">
        <ItemIcon itemId={item.itemId} size={64} />
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-3">
            {tierLabel(item) && (
              <span className="tabular font-display text-[26px] leading-none text-secondary">
                {tierLabel(item)}
              </span>
            )}
            <h2 className="font-display text-[26px] leading-tight font-medium text-fg">
              {itemName(item, i18n.language)}
            </h2>
          </div>
          <p className="mt-1 flex flex-wrap items-center gap-2 text-[12.5px] text-fg-muted">
            {item.itemId}
            <Badge tone="secondary">{t("crafting.gameData")}</Badge>
          </p>
        </div>
        <Link
          to={`/market/${encodeURIComponent(item.itemId)}`}
          className="inline-flex h-9 items-center gap-2 rounded-control border border-line-subtle px-3 text-[13px] text-fg hover:bg-surface-hover [&_svg]:size-4"
        >
          <Store aria-hidden />
          {t("crafting.seeMarket")}
        </Link>
      </header>
      <Simulator key={item.itemId} view={view.data} />
    </>
  );
}

export function CraftingPage() {
  const { t } = useTranslation();
  const { itemId } = useParams();
  const status = useCatalogStatus();
  const ready = (status.data?.recipeCount ?? 0) > 0;
  return (
    <Page>
      <PageHeader title={t("crafting.title")} subtitle={t("crafting.subtitle")} />
      <CatalogGate need="recipes" />
      {status.isLoading ? (
        <LoadingState />
      ) : !ready ? null : itemId ? (
        <>
          <Link
            to="/crafting"
            className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-fg-secondary hover:text-fg [&_svg]:size-4"
          >
            <ArrowLeft aria-hidden />
            {t("crafting.otherItem")}
          </Link>
          <ItemCrafting itemId={decodeURIComponent(itemId)} />
        </>
      ) : (
        <ItemSearchPanel />
      )}
    </Page>
  );
}
