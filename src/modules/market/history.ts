import { MARKET_LOCATIONS, type HistorySeries, type MarketLocation } from "@/core/contracts";

/** Colour follows the city (fixed slot), never its rank or visibility. */
export function seriesColor(location: MarketLocation): string {
  return `var(--bn-series-${MARKET_LOCATIONS.indexOf(location) + 1})`;
}

export type HistoryRow = { observedAt: string } & Partial<Record<MarketLocation, number>>;

/** Pivots series into one row per date, each city a column (missing = absent, not zero). */
export function pivotHistory(series: HistorySeries[]): HistoryRow[] {
  const byDate = new Map<string, HistoryRow>();
  for (const s of series) {
    for (const p of s.points) {
      const row = byDate.get(p.observedAt) ?? { observedAt: p.observedAt };
      row[s.location] = p.avgPrice;
      byDate.set(p.observedAt, row);
    }
  }
  return [...byDate.values()].sort((a, b) => a.observedAt.localeCompare(b.observedAt));
}
