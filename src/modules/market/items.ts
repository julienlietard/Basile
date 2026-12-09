import type { CatalogItem, MarketLocation, MarketPrice } from "@/core/contracts";
import { MARKET_LOCATIONS } from "@/core/contracts";

/** Localised item name with a clear fallback: other language, then the game identifier. */
export function itemName(item: CatalogItem, language: string): string {
  const preferred = language.startsWith("fr") ? item.nameFr : item.nameEn;
  const other = language.startsWith("fr") ? item.nameEn : item.nameFr;
  return preferred ?? other ?? item.itemId;
}

/** Albion shorthand: `4.1` for tier 4, enchantment 1; `4` without enchantment. */
export function tierLabel(item: Pick<CatalogItem, "tier" | "enchantment">): string | null {
  if (item.tier === null) return null;
  return item.enchantment > 0 ? `${item.tier}.${item.enchantment}` : `${item.tier}`;
}

export interface PriceRow {
  location: MarketLocation;
  /** `null` when the source has no line for this city and quality. */
  price: MarketPrice | null;
}

/** One row per known city (fixed order), for the chosen quality. */
export function rowsForQuality(prices: MarketPrice[], quality: number): PriceRow[] {
  return MARKET_LOCATIONS.map((location) => ({
    location,
    price: prices.find((p) => p.location === location && p.quality === quality) ?? null,
  }));
}

/**
 * Cheapest place to buy (lowest sell order). The Black Market is excluded: players
 * cannot buy from it.
 */
export function cheapestBuy(rows: PriceRow[]): PriceRow | null {
  let best: PriceRow | null = null;
  for (const row of rows) {
    const value = row.price?.sellPriceMin ?? null;
    if (value === null || row.location === "black_market") continue;
    if (best === null || value < (best.price?.sellPriceMin ?? Infinity)) best = row;
  }
  return best;
}

/** Best paid instant sale (highest buy order), Black Market included. */
export function bestSell(rows: PriceRow[]): PriceRow | null {
  let best: PriceRow | null = null;
  for (const row of rows) {
    const value = row.price?.buyPriceMax ?? null;
    if (value === null) continue;
    if (best === null || value > (best.price?.buyPriceMax ?? -Infinity)) best = row;
  }
  return best;
}

/** Most recent retrieval among cached lines, or `null` if nothing was ever fetched. */
export function lastRetrieved(prices: MarketPrice[]): string | null {
  let latest: string | null = null;
  for (const p of prices) if (latest === null || p.retrievedAt > latest) latest = p.retrievedAt;
  return latest;
}

/**
 * Address of an item icon on the local `bnicon` scheme (see `src-tauri/src/lib.rs`).
 * Tauri exposes custom schemes as `http://<scheme>.localhost/` on Windows.
 */
export function iconUrl(
  itemId: string,
  quality = 1,
  windows: boolean = typeof navigator !== "undefined" && navigator.userAgent.includes("Windows"),
): string {
  const path = `${encodeURIComponent(itemId)}?quality=${quality}`;
  return windows ? `http://bnicon.localhost/${path}` : `bnicon://localhost/${path}`;
}
