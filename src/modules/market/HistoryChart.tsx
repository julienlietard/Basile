import { useMemo, useState } from "react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
  type TooltipValueType,
} from "recharts";
import { useTranslation } from "react-i18next";
import { MARKET_LOCATIONS, type HistorySeries, type MarketLocation } from "@/core/contracts";
import { pivotHistory, seriesColor } from "./history";
import { cn } from "@/core/utils/cn";
import { formatNumber } from "@/core/utils/format";

function dayLabel(iso: string, locale: string): string {
  return new Intl.DateTimeFormat(locale, {
    day: "numeric",
    month: "short",
    timeZone: "UTC",
  }).format(new Date(iso));
}

function ChartTooltip({
  active,
  payload,
  label,
}: TooltipContentProps<TooltipValueType, string | number>) {
  const { t, i18n } = useTranslation();
  if (!active || !payload?.length || typeof label !== "string") return null;
  return (
    <div className="rounded-control border border-line bg-surface-raised px-3 py-2 shadow-lg">
      <p className="pb-1 text-[12px] text-fg-muted">{dayLabel(label, i18n.language)}</p>
      <ul className="flex flex-col gap-0.5">
        {[...payload]
          .sort((a, b) => Number(b.value) - Number(a.value))
          .map((entry) => (
            <li key={String(entry.dataKey)} className="flex items-center gap-2 text-[12.5px]">
              <span
                aria-hidden
                className="size-2 rounded-full"
                style={{ background: seriesColor(entry.dataKey as MarketLocation) }}
              />
              <span className="text-fg-secondary">
                {t(`locations.${entry.dataKey as MarketLocation}`)}
              </span>
              <span className="tabular ml-auto pl-4 text-fg">
                {formatNumber(Number(entry.value), i18n.language)}
              </span>
            </li>
          ))}
      </ul>
    </div>
  );
}

export function HistoryChart({ series }: { series: HistorySeries[] }) {
  const { t, i18n } = useTranslation();
  const available = useMemo(
    () => MARKET_LOCATIONS.filter((l) => series.some((s) => s.location === l && s.points.length)),
    [series],
  );
  const [hidden, setHidden] = useState<Set<MarketLocation>>(new Set());
  const visible = available.filter((l) => !hidden.has(l));
  const data = useMemo(() => pivotHistory(series), [series]);
  const compact = new Intl.NumberFormat(i18n.language, { notation: "compact" });

  const toggle = (location: MarketLocation) =>
    setHidden((prev) => {
      const next = new Set(prev);
      if (next.has(location)) next.delete(location);
      else next.add(location);
      return next;
    });

  return (
    <div>
      <fieldset className="flex flex-wrap gap-1.5 px-5 pb-3">
        <legend className="sr-only">{t("market.history.cities")}</legend>
        {available.map((location) => {
          const on = !hidden.has(location);
          return (
            <button
              key={location}
              type="button"
              aria-pressed={on}
              onClick={() => toggle(location)}
              className={cn(
                "inline-flex h-7 items-center gap-1.5 rounded-control border px-2.5 text-[12.5px] transition-colors duration-(--bn-duration)",
                on
                  ? "border-line bg-surface-raised text-fg"
                  : "border-line-subtle text-fg-muted hover:text-fg-secondary",
              )}
            >
              <span
                aria-hidden
                className={cn("size-2 rounded-full", !on && "opacity-30")}
                style={{ background: seriesColor(location) }}
              />
              {t(`locations.${location}`)}
            </button>
          );
        })}
      </fieldset>
      <figure aria-label={t("market.history.chartLabel")} className="h-[280px] px-2">
        <ResponsiveContainer width="100%" height="100%">
          <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 8 }}>
            <CartesianGrid stroke="var(--bn-border-subtle)" vertical={false} />
            <XAxis
              dataKey="observedAt"
              tickFormatter={(v: string) => dayLabel(v, i18n.language)}
              stroke="var(--bn-fg-muted)"
              tick={{ fill: "var(--bn-fg-muted)", fontSize: 11.5 }}
              tickLine={false}
              axisLine={{ stroke: "var(--bn-border)" }}
              minTickGap={24}
            />
            <YAxis
              tickFormatter={(v: number) => compact.format(v)}
              tick={{ fill: "var(--bn-fg-muted)", fontSize: 11.5 }}
              tickLine={false}
              axisLine={false}
              width={48}
              domain={["auto", "auto"]}
            />
            <Tooltip
              content={ChartTooltip}
              cursor={{ stroke: "var(--bn-fg-muted)", strokeDasharray: "3 3" }}
            />
            {visible.map((location) => (
              <Line
                key={location}
                type="monotone"
                dataKey={location}
                stroke={seriesColor(location)}
                strokeWidth={2}
                dot={false}
                activeDot={{ r: 4, strokeWidth: 2, stroke: "var(--bn-surface)" }}
                isAnimationActive={false}
              />
            ))}
          </LineChart>
        </ResponsiveContainer>
      </figure>
      {/* Table view of the same data for screen readers. */}
      <table className="sr-only">
        <caption>{t("market.history.chartLabel")}</caption>
        <thead>
          <tr>
            <th scope="col">{t("market.history.date")}</th>
            {available.map((l) => (
              <th key={l} scope="col">
                {t(`locations.${l}`)}
              </th>
            ))}
          </tr>
        </thead>
        <tbody>
          {data.map((row) => (
            <tr key={row.observedAt}>
              <th scope="row">{dayLabel(row.observedAt, i18n.language)}</th>
              {available.map((l) => (
                <td key={l}>{formatNumber(row[l], i18n.language) ?? t("common.noData")}</td>
              ))}
            </tr>
          ))}
        </tbody>
      </table>
    </div>
  );
}
