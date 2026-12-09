import { useEffect, useRef, useState } from "react";
import { Link, useParams } from "react-router";
import { AlertTriangle, ArrowLeft, Calculator, LineChart, RefreshCw } from "lucide-react";
import { useTranslation } from "react-i18next";
import {
  QUALITIES,
  REGIONS,
  type CatalogItem,
  type ItemDetail,
  type Region,
} from "@/core/contracts";
import { toAppError } from "@/core/ipc/invoke";
import { Page } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Field, Select } from "@/components/ui/Field";
import { Panel, PanelHeader } from "@/components/ui/Panel";
import { EmptyState, ErrorState, LoadingState } from "@/components/feedback/States";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { cn } from "@/core/utils/cn";
import { formatDateTime } from "@/core/utils/format";
import {
  useCachedHistory,
  useCachedPrices,
  useDefaultMarketRegion,
  useItem,
  useRefreshHistory,
  useRefreshPrices,
} from "./api";
import { shouldAutoRefresh } from "./freshness";
import { HistoryChart } from "./HistoryChart";
import { bestSell, cheapestBuy, itemName, lastRetrieved, rowsForQuality, tierLabel } from "./items";
import { PriceTable } from "./PriceTable";

const spin = (on: boolean) => (on ? "animate-spin motion-reduce:animate-none" : undefined);

function BackLink() {
  const { t } = useTranslation();
  return (
    <Link
      to="/market"
      className="mb-5 inline-flex items-center gap-1.5 text-[13px] text-fg-secondary hover:text-fg"
    >
      <ArrowLeft className="size-4" aria-hidden />
      {t("market.item.back")}
    </Link>
  );
}

function VariantSwitch({ item, variants }: { item: CatalogItem; variants: CatalogItem[] }) {
  const { t } = useTranslation();
  if (variants.length < 2) return null;
  return (
    <div className="flex flex-col gap-1.5">
      <span className="text-[13px] font-medium text-fg-secondary">{t("market.item.variants")}</span>
      <nav aria-label={t("market.item.variants")} className="flex h-9 items-center gap-1">
        {variants.map((v) => {
          const current = v.itemId === item.itemId;
          return (
            <Link
              key={v.itemId}
              to={`/market/${encodeURIComponent(v.itemId)}`}
              aria-current={current ? "page" : undefined}
              className={cn(
                "tabular inline-flex h-8 min-w-10 items-center justify-center rounded-control border px-2 text-[13px] transition-colors duration-(--bn-duration)",
                current
                  ? "border-accent/50 bg-accent-soft text-accent"
                  : "border-line text-fg-secondary hover:bg-surface-hover hover:text-fg",
              )}
            >
              {tierLabel(v) ?? `.${v.enchantment}`}
            </Link>
          );
        })}
      </nav>
    </div>
  );
}

function HistoryPanel({
  itemId,
  region,
  quality,
}: {
  itemId: string;
  region: Region;
  quality: number;
}) {
  const { t, i18n } = useTranslation();
  const errorMessage = useErrorMessage();
  const history = useCachedHistory(itemId, region, quality, "24");
  const refresh = useRefreshHistory();
  const { mutate } = refresh;
  const attempted = useRef(new Set<string>());

  useEffect(() => {
    if (!history.data) return;
    const key = `${region}:${itemId}:${quality}`;
    if (attempted.current.has(key) || !shouldAutoRefresh(history.data.retrievedAt)) return;
    attempted.current.add(key);
    mutate({ itemId, region, quality, timeScale: "24" });
  }, [history.data, itemId, region, quality, mutate]);

  const series = history.data?.series ?? [];
  const hasPoints = series.some((s) => s.points.length > 0);

  return (
    <Panel className="mt-6 pb-5">
      <PanelHeader
        icon={<LineChart />}
        title={t("market.history.title")}
        actions={
          <Button
            size="sm"
            variant="ghost"
            disabled={refresh.isPending}
            onClick={() => mutate({ itemId, region, quality, timeScale: "24" })}
          >
            <RefreshCw className={spin(refresh.isPending)} />
            {t("market.history.refresh")}
          </Button>
        }
      />
      <p className="-mt-1 px-5 pb-4 text-[12.5px] text-fg-muted">
        {t("market.history.subtitle", { quality: t(`qualities.q${quality as 1}`) })}
        {history.data?.retrievedAt &&
          ` ${t("market.item.retrievedAt", { date: formatDateTime(history.data.retrievedAt, i18n.language) ?? "" })}`}
      </p>
      {refresh.isError && (
        <p role="alert" className="mx-5 mb-3 flex items-start gap-2 text-[12.5px] text-warning">
          <AlertTriangle className="mt-0.5 size-3.5 shrink-0" aria-hidden />
          {errorMessage(refresh.error)}
        </p>
      )}
      {history.isLoading ? (
        <LoadingState className="px-5" />
      ) : history.error ? (
        <ErrorState className="px-5" error={history.error} onRetry={() => void history.refetch()} />
      ) : hasPoints ? (
        <HistoryChart series={series} />
      ) : (
        <p className="px-5 py-6 text-[13px] text-fg-muted">
          {refresh.isPending
            ? t("common.loading")
            : history.data?.retrievedAt
              ? t("market.history.empty")
              : t("market.history.notLoaded")}
        </p>
      )}
    </Panel>
  );
}

function ItemView({ detail }: { detail: ItemDetail }) {
  const { t, i18n } = useTranslation();
  const { item, variants } = detail;
  const itemId = item.itemId;
  const errorMessage = useErrorMessage();
  const defaultRegion = useDefaultMarketRegion();
  const [regionOverride, setRegion] = useState<Region | null>(null);
  const region = regionOverride ?? defaultRegion;
  const [quality, setQuality] = useState<number>(1);
  const prices = useCachedPrices(itemId, region);
  const refresh = useRefreshPrices();
  const { mutate } = refresh;
  const attempted = useRef(new Set<string>());

  // Open = refresh once if the cache is missing or older than 10 minutes (one request).
  useEffect(() => {
    if (!region || !prices.data) return;
    const key = `${region}:${itemId}`;
    if (attempted.current.has(key) || !shouldAutoRefresh(lastRetrieved(prices.data.prices))) return;
    attempted.current.add(key);
    mutate({ itemId, region });
  }, [prices.data, itemId, region, mutate]);

  const name = itemName(item, i18n.language);
  const tier = tierLabel(item);
  const all = prices.data?.prices ?? [];
  const rows = rowsForQuality(all, quality);
  const retrieved = lastRetrieved(all);
  const buy = cheapestBuy(rows);
  const sell = bestSell(rows);
  const hasAnyPrice = rows.some(
    (r) => r.price && (r.price.sellPriceMin !== null || r.price.buyPriceMax !== null),
  );

  const calcParams = new URLSearchParams({ item: itemId, quality: String(quality) });
  if (buy?.price?.sellPriceMin) calcParams.set("buy", String(buy.price.sellPriceMin));
  if (sell?.price?.buyPriceMax) calcParams.set("sell", String(sell.price.buyPriceMax));

  return (
    <Page>
      <BackLink />
      <header className="flex flex-wrap items-end gap-x-6 gap-y-3 pb-6">
        <div className="min-w-0 flex-1">
          <div className="flex items-baseline gap-3">
            {tier && (
              <span className="tabular font-display text-[30px] leading-none text-accent">
                {tier}
              </span>
            )}
            <h1 className="font-display text-[30px] leading-[1.15] font-medium text-fg">{name}</h1>
          </div>
          <p className="mt-2 flex flex-wrap items-center gap-2 text-[12.5px] text-fg-muted">
            <span>{itemId}</span>
            {item.tier !== null && <Badge>{t("market.item.tier", { tier: item.tier })}</Badge>}
            <Badge tone="warning">{t("dashboard.sources.community")}</Badge>
          </p>
        </div>
        <Link
          to={`/calculator?${calcParams.toString()}`}
          className="inline-flex h-9 items-center gap-2 rounded-control border border-line bg-surface-raised px-3.5 text-sm text-fg hover:bg-surface-hover [&_svg]:size-4"
        >
          <Calculator aria-hidden />
          {t("market.item.calculate")}
        </Link>
      </header>

      <div className="flex flex-wrap items-end gap-4 pb-5">
        <VariantSwitch item={item} variants={variants} />
        <Field label={t("market.item.quality")} className="w-44">
          {(p) => (
            <Select {...p} value={quality} onChange={(e) => setQuality(Number(e.target.value))}>
              {QUALITIES.map((q) => (
                <option key={q} value={q}>
                  {t(`qualities.q${q}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t("market.item.region")} className="w-40">
          {(p) => (
            <Select
              {...p}
              value={region ?? ""}
              onChange={(e) => setRegion(e.target.value as Region)}
            >
              {REGIONS.map((r) => (
                <option key={r} value={r}>
                  {t(`regions.${r}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <div className="ml-auto flex flex-col items-end gap-1">
          <Button
            disabled={!region || refresh.isPending}
            onClick={() => region && mutate({ itemId, region })}
          >
            <RefreshCw className={spin(refresh.isPending)} />
            {refresh.isPending ? t("market.item.refreshing") : t("market.item.refresh")}
          </Button>
          <span className="text-[12px] text-fg-muted">
            {retrieved
              ? t("market.item.retrievedAt", {
                  date: formatDateTime(retrieved, i18n.language) ?? "",
                })
              : t("market.item.neverRetrieved")}
          </span>
        </div>
      </div>

      {refresh.isError && (
        <div
          role="alert"
          className="mb-4 flex items-start gap-2.5 rounded-control border border-warning/30 bg-warning-soft px-4 py-3 text-[13px] text-fg"
        >
          <AlertTriangle className="mt-0.5 size-4 shrink-0 text-warning" aria-hidden />
          <div>
            <p>{errorMessage(refresh.error)}</p>
            {all.length > 0 && (
              <p className="text-fg-secondary">{t("market.item.refreshFailed")}</p>
            )}
          </div>
        </div>
      )}

      <Panel className="pb-4">
        <PanelHeader title={t("market.item.pricesTitle")} />
        {prices.isLoading ? (
          <LoadingState className="px-5" />
        ) : prices.error ? (
          <ErrorState className="px-5" error={prices.error} onRetry={() => void prices.refetch()} />
        ) : !hasAnyPrice && refresh.isPending ? (
          <LoadingState className="px-5" />
        ) : !hasAnyPrice && !retrieved ? (
          <p className="px-5 py-6 text-[13px] text-fg-muted">{t("market.item.neverRetrieved")}</p>
        ) : !hasAnyPrice ? (
          <EmptyState
            className="px-5"
            title={t("market.item.noPricesTitle")}
            body={t("market.item.noPricesBody")}
          />
        ) : (
          <PriceTable rows={rows} />
        )}
      </Panel>
      <p className="mt-3 text-[12px] text-fg-muted">{t("market.item.sourceNote")}</p>

      {region && <HistoryPanel itemId={itemId} region={region} quality={quality} />}
    </Page>
  );
}

export function ItemPage() {
  const { t } = useTranslation();
  const { itemId = "" } = useParams();
  const item = useItem(itemId);

  if (item.isLoading) {
    return (
      <Page>
        <LoadingState />
      </Page>
    );
  }
  if (item.error) {
    const notFound = ["not_found", "validation"].includes(toAppError(item.error).code);
    return (
      <Page>
        <BackLink />
        {notFound ? (
          <EmptyState title={t("market.item.notFoundTitle")} body={t("market.item.notFoundBody")} />
        ) : (
          <ErrorState error={item.error} onRetry={() => void item.refetch()} />
        )}
      </Page>
    );
  }
  if (!item.data) return null;
  return <ItemView key={item.data.item.itemId} detail={item.data} />;
}
