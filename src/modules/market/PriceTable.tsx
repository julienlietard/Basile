import { useTranslation } from "react-i18next";
import { Badge } from "@/components/ui/Badge";
import { cn } from "@/core/utils/cn";
import { formatDateTime, formatNumber } from "@/core/utils/format";
import { formatAge, freshnessOf, type Freshness } from "./freshness";
import { bestSell, cheapestBuy, type PriceRow } from "./items";

const ageTone: Record<Freshness, string> = {
  fresh: "text-success",
  recent: "text-fg-muted",
  old: "text-warning",
};

function PriceCell({
  value,
  at,
  highlight,
  quality,
}: {
  value: number | null;
  at: string | null;
  highlight: string | null;
  /** Shown when the table mixes qualities. */
  quality: number | null;
}) {
  const { t, i18n } = useTranslation();
  const formatted = formatNumber(value, i18n.language);
  if (formatted === null) {
    return <span className="text-[13px] text-fg-muted">{t("common.noData")}</span>;
  }
  const freshness = freshnessOf(at);
  return (
    <div className="flex flex-col items-end gap-0.5">
      <span className="flex items-center gap-2">
        {highlight && <Badge tone="primary">{highlight}</Badge>}
        <span className={cn("tabular text-sm", highlight ? "font-semibold text-fg" : "text-fg")}>
          {formatted}
        </span>
      </span>
      {quality !== null && (
        <span className="text-[11.5px] text-fg-secondary">{t(`qualities.q${quality as 1}`)}</span>
      )}
      <span
        className={cn("text-[11.5px]", freshness ? ageTone[freshness] : "text-fg-muted")}
        title={formatDateTime(at, i18n.language) ?? undefined}
      >
        {formatAge(at, i18n.language) ?? t("common.notProvided")}
      </span>
    </div>
  );
}

export function PriceTable({
  rows,
  showQuality = false,
}: {
  rows: PriceRow[];
  showQuality?: boolean;
}) {
  const { t } = useTranslation();
  const buy = cheapestBuy(rows);
  const sell = bestSell(rows);
  return (
    <div>
      <table className="w-full border-collapse">
        <thead>
          <tr className="text-left text-[12px] text-fg-muted">
            <th scope="col" className="px-5 pb-2 font-medium">
              {t("market.item.city")}
            </th>
            <th scope="col" className="px-5 pb-2 text-right font-medium">
              {t("market.item.sellMin")}
            </th>
            <th scope="col" className="px-5 pb-2 text-right font-medium">
              {t("market.item.buyMax")}
            </th>
          </tr>
        </thead>
        <tbody>
          {rows.map((row) => (
            <tr key={row.location} className="border-t border-line-subtle">
              <th scope="row" className="px-5 py-2.5 text-left text-sm font-normal text-fg">
                {t(`locations.${row.location}`)}
              </th>
              <td className="px-5 py-2.5 text-right">
                <PriceCell
                  value={row.price?.sellPriceMin ?? null}
                  at={row.price?.sellPriceMinAt ?? null}
                  highlight={buy?.location === row.location ? t("market.item.bestBuy") : null}
                  quality={showQuality ? row.sellQuality : null}
                />
              </td>
              <td className="px-5 py-2.5 text-right">
                <PriceCell
                  value={row.price?.buyPriceMax ?? null}
                  at={row.price?.buyPriceMaxAt ?? null}
                  highlight={sell?.location === row.location ? t("market.item.bestSell") : null}
                  quality={showQuality ? row.buyQuality : null}
                />
              </td>
            </tr>
          ))}
        </tbody>
      </table>
      <dl className="mt-3 grid gap-1 px-5 text-[12px] text-fg-muted">
        <div className="flex gap-2">
          <dt className="font-medium text-fg-secondary">{t("market.item.sellMin")}</dt>
          <dd>{t("market.item.sellMinHint")}</dd>
        </div>
        <div className="flex gap-2">
          <dt className="font-medium text-fg-secondary">{t("market.item.buyMax")}</dt>
          <dd>{t("market.item.buyMaxHint")}</dd>
        </div>
      </dl>
    </div>
  );
}
