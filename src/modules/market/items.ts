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

/** Choice meaning "every quality": each city shows its best offers, whatever their quality. */
export const ALL_QUALITIES = 0;

export interface PriceRow {
  location: MarketLocation;
  /** `null` when the source has no line for this city and quality. */
  price: MarketPrice | null;
  /** Quality of the sell price and of the buy order shown (they may differ across qualities). */
  sellQuality: number | null;
  buyQuality: number | null;
}

/**
 * One row per known city (fixed order), for the chosen quality. With ALL_QUALITIES, each city
 * gets its lowest sell price and its highest buy order among all qualities, each with the
 * quality it belongs to (never presented as one quality's price).
 */
export function rowsForQuality(prices: MarketPrice[], quality: number): PriceRow[] {
  return MARKET_LOCATIONS.map((location) => {
    if (quality !== ALL_QUALITIES) {
      const price = prices.find((p) => p.location === location && p.quality === quality) ?? null;
      return {
        location,
        price,
        sellQuality: price?.sellPriceMin != null ? quality : null,
        buyQuality: price?.buyPriceMax != null ? quality : null,
      };
    }
    const lines = prices.filter((p) => p.location === location);
    let sell: MarketPrice | null = null;
    let buy: MarketPrice | null = null;
    for (const p of lines) {
      if (p.sellPriceMin !== null && (sell === null || p.sellPriceMin < (sell.sellPriceMin ?? 0)))
        sell = p;
      if (p.buyPriceMax !== null && (buy === null || p.buyPriceMax > (buy.buyPriceMax ?? 0)))
        buy = p;
    }
    const base = sell ?? buy;
    return {
      location,
      price: base && {
        ...base,
        sellPriceMin: sell?.sellPriceMin ?? null,
        sellPriceMinAt: sell?.sellPriceMinAt ?? null,
        buyPriceMax: buy?.buyPriceMax ?? null,
        buyPriceMaxAt: buy?.buyPriceMaxAt ?? null,
      },
      sellQuality: sell?.quality ?? null,
      buyQuality: buy?.quality ?? null,
    };
  });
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
