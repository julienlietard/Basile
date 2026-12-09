import type { CatalogItem, HarvestView, MarketPrice } from "@/core/contracts";

/** Calendar date `days` before `today` (both `YYYY-MM-DD`). */
export function daysBefore(today: string, days: number): string {
  const d = new Date(`${today}T00:00:00Z`);
  d.setUTCDate(d.getUTCDate() - days);
  return d.toISOString().slice(0, 10);
}

/** Whole days from `from` to `to` (calendar dates), never negative. */
export function daysBetween(from: string, to: string): number {
  const ms = Date.parse(`${to}T00:00:00Z`) - Date.parse(`${from}T00:00:00Z`);
  return Number.isNaN(ms) ? 0 : Math.max(0, Math.round(ms / 86_400_000));
}

export interface HarvestTotal {
  itemId: string;
  item: CatalogItem | null;
  quantity: number;
}

/** Quantities harvested per item since a date (included), largest first. */
export function harvestTotals(harvests: HarvestView[], since: string): HarvestTotal[] {
  const totals = new Map<string, HarvestTotal>();
  for (const h of harvests) {
    if (h.harvestedOn < since) continue;
    const t = totals.get(h.itemId) ?? { itemId: h.itemId, item: h.item, quantity: 0 };
    t.quantity += h.quantity;
    totals.set(h.itemId, t);
  }
  return [...totals.values()].sort((a, b) => b.quantity - a.quantity);
}

/**
 * What one unit sells for at once: the highest buy order among cities, normal quality. A
 * conservative value (an order placed at the lowest sell price may earn more, later).
 */
export function instantSaleValue(prices: MarketPrice[]): number | null {
  let best: number | null = null;
  for (const p of prices) {
    if (p.quality !== 1 || p.buyPriceMax === null) continue;
    if (best === null || p.buyPriceMax > best) best = p.buyPriceMax;
  }
  return best;
}
