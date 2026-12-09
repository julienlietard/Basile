import { useDeferredValue, useState } from "react";
import { Link } from "react-router";
import { Download, PackageSearch, RefreshCw, Search } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { CatalogItem } from "@/core/contracts";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select } from "@/components/ui/Field";
import { Panel } from "@/components/ui/Panel";
import { EmptyState, ErrorState, LoadingState } from "@/components/feedback/States";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { toast } from "@/core/stores/toast";
import { formatDateTime } from "@/core/utils/format";
import { useCatalogStatus, useDefaultMarketRegion, useImportCatalog, useItemSearch } from "./api";
import { ItemIcon } from "./ItemIcon";
import { itemName, tierLabel } from "./items";

const TIERS = [1, 2, 3, 4, 5, 6, 7, 8] as const;
const ENCHANTMENTS = [0, 1, 2, 3, 4] as const;
const SEARCH_LIMIT = 60;

function parseFilter(value: string): number | null {
  return value === "" ? null : Number(value);
}

function CatalogDownload() {
  const { t } = useTranslation();
  const importCatalog = useImportCatalog();
  const errorMessage = useErrorMessage();
  return (
    <Panel className="px-6 py-6">
      <EmptyState
        className="py-0"
        icon={<PackageSearch />}
        title={t("market.catalog.missingTitle")}
        body={t("market.catalog.missingBody")}
        action={
          <Button
            variant="primary"
            disabled={importCatalog.isPending}
            onClick={() =>
              importCatalog.mutate(undefined, {
                onSuccess: (s) =>
                  toast.success(t("market.catalog.imported", { count: s.itemCount })),
                onError: (e) => toast.error(errorMessage(e)),
              })
            }
          >
            <Download />
            {importCatalog.isPending
              ? t("market.catalog.downloading")
              : t("market.catalog.download")}
          </Button>
        }
      />
    </Panel>
  );
}

function ResultRow({ item }: { item: CatalogItem }) {
  const { i18n } = useTranslation();
  const tier = tierLabel(item);
  return (
    <li>
      <Link
        to={`/market/${encodeURIComponent(item.itemId)}`}
        className="flex items-center gap-3 rounded-control px-3 py-2 transition-colors duration-(--bn-duration) hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none"
      >
        <ItemIcon itemId={item.itemId} size={32} />
        <span className="tabular w-9 shrink-0 text-right font-display text-[15px] text-secondary">
          {tier ?? ""}
        </span>
        <span className="min-w-0 flex-1 truncate text-sm text-fg">
          {itemName(item, i18n.language)}
        </span>
        <span className="truncate text-[12px] text-fg-muted">{item.baseId}</span>
      </Link>
    </li>
  );
}

function SearchResults({
  text,
  tier,
  enchantment,
}: {
  text: string;
  tier: number | null;
  enchantment: number | null;
}) {
  const { t } = useTranslation();
  const enabled = text.trim().length >= 2 || tier !== null;
  const results = useItemSearch(text.trim(), tier, enchantment, enabled);

  if (!enabled)
    return <p className="px-3 py-6 text-[13px] text-fg-muted">{t("market.typeToSearch")}</p>;
  if (results.isLoading) return <LoadingState className="px-3" />;
  if (results.error)
    return <ErrorState error={results.error} onRetry={() => void results.refetch()} />;
  const items = results.data ?? [];
  if (items.length === 0) {
    return (
      <EmptyState
        className="px-3"
        title={t("market.noResultsTitle")}
        body={t("market.noResultsBody")}
      />
    );
  }
  return (
    <div>
      <p className="px-3 pb-2 text-[12px] text-fg-muted" aria-live="polite">
        {t("market.results", { count: items.length })}
      </p>
      <ul className="flex flex-col" aria-label={t("market.searchLabel")}>
        {items.map((item) => (
          <ResultRow key={item.baseId} item={item} />
        ))}
      </ul>
      {items.length >= SEARCH_LIMIT && (
        <p className="px-3 pt-3 text-[12px] text-fg-muted">{t("market.resultsLimited")}</p>
      )}
    </div>
  );
}

export function MarketPage() {
  const { t, i18n } = useTranslation();
  const status = useCatalogStatus();
  const region = useDefaultMarketRegion();
  const importCatalog = useImportCatalog();
  const errorMessage = useErrorMessage();
  const [text, setText] = useState("");
  const [tier, setTier] = useState<number | null>(null);
  const [enchantment, setEnchantment] = useState<number | null>(null);
  const deferredText = useDeferredValue(text);

  return (
    <Page>
      <PageHeader
        title={t("market.title")}
        subtitle={region ? t("market.subtitle", { region: t(`regions.${region}`) }) : undefined}
      />
      {status.isLoading ? (
        <LoadingState />
      ) : status.error ? (
        <ErrorState error={status.error} onRetry={() => void status.refetch()} />
      ) : !status.data || status.data.itemCount === 0 ? (
        <CatalogDownload />
      ) : (
        <>
          <Panel className="px-5 pt-5 pb-3">
            <div className="grid grid-cols-[1fr_120px_140px] gap-3 px-0">
              <Field label={t("market.searchLabel")}>
                {(p) => (
                  <div className="relative">
                    <Search
                      aria-hidden
                      className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-muted"
                    />
                    <Input
                      {...p}
                      autoFocus
                      type="search"
                      autoComplete="off"
                      spellCheck={false}
                      className="pl-9"
                      placeholder={t("market.searchPlaceholder")}
                      value={text}
                      onChange={(e) => setText(e.target.value)}
                    />
                  </div>
                )}
              </Field>
              <Field label={t("market.tier")}>
                {(p) => (
                  <Select
                    {...p}
                    value={tier ?? ""}
                    onChange={(e) => setTier(parseFilter(e.target.value))}
                  >
                    <option value="">{t("market.any")}</option>
                    {TIERS.map((v) => (
                      <option key={v} value={v}>
                        T{v}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
              <Field label={t("market.enchantment")}>
                {(p) => (
                  <Select
                    {...p}
                    value={enchantment ?? ""}
                    onChange={(e) => setEnchantment(parseFilter(e.target.value))}
                  >
                    <option value="">{t("market.any")}</option>
                    {ENCHANTMENTS.map((v) => (
                      <option key={v} value={v}>
                        .{v}
                      </option>
                    ))}
                  </Select>
                )}
              </Field>
            </div>
            <div className="-mx-2 mt-4 border-t border-line-subtle pt-3">
              <SearchResults text={deferredText} tier={tier} enchantment={enchantment} />
            </div>
          </Panel>
          <footer className="mt-4 flex flex-wrap items-center gap-x-4 gap-y-2 text-[12.5px] text-fg-muted">
            <span>
              {t("market.catalog.status", {
                count: status.data.itemCount,
                date: formatDateTime(status.data.importedAt, i18n.language) ?? "",
              })}
            </span>
            <Badge>{t("market.catalog.source")}</Badge>
            <Button
              size="sm"
              variant="ghost"
              className="ml-auto"
              disabled={importCatalog.isPending}
              onClick={() =>
                importCatalog.mutate(undefined, {
                  onSuccess: (s) =>
                    toast.success(t("market.catalog.imported", { count: s.itemCount })),
                  onError: (e) => toast.error(errorMessage(e)),
                })
              }
            >
              <RefreshCw
                className={
                  importCatalog.isPending ? "animate-spin motion-reduce:animate-none" : undefined
                }
              />
              {importCatalog.isPending
                ? t("market.catalog.downloading")
                : t("market.catalog.update")}
            </Button>
          </footer>
        </>
      )}
    </Page>
  );
}
