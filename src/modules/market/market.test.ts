import { describe, expect, it } from "vitest";
import type { CatalogItem, MarketPrice } from "@/core/contracts";
import { formatAge, freshnessOf, shouldAutoRefresh } from "./freshness";
import {
  ALL_QUALITIES,
  bestSell,
  cheapestBuy,
  itemName,
  lastRetrieved,
  rowsForQuality,
  tierLabel,
} from "./items";

const item: CatalogItem = {
  itemId: "T4_BAG@1",
  baseId: "T4_BAG",
  tier: 4,
  enchantment: 1,
  nameEn: "Adept's Bag",
  nameFr: "Sac de l'adepte",
  slot: "bag",
  twoHanded: false,
  itemPower: 800,
  gameIndex: null,
};

function price(overrides: Partial<MarketPrice>): MarketPrice {
  return {
    location: "caerleon",
    quality: 1,
    sellPriceMin: null,
    sellPriceMinAt: null,
    sellPriceMax: null,
    sellPriceMaxAt: null,
    buyPriceMin: null,
    buyPriceMinAt: null,
    buyPriceMax: null,
    buyPriceMaxAt: null,
    provider: "albion_data_project",
    retrievedAt: "2026-12-08T10:00:00.000Z",
    ...overrides,
  };
}

describe("item names", () => {
  it("uses the UI language, then the other one, then the id", () => {
    expect(itemName(item, "fr-FR")).toBe("Sac de l'adepte");
    expect(itemName(item, "en-GB")).toBe("Adept's Bag");
    expect(itemName({ ...item, nameFr: null }, "fr-FR")).toBe("Adept's Bag");
    expect(itemName({ ...item, nameFr: null, nameEn: null }, "fr-FR")).toBe("T4_BAG@1");
  });

  it("formats tier and enchantment", () => {
    expect(tierLabel(item)).toBe("4.1");
    expect(tierLabel({ tier: 8, enchantment: 0 })).toBe("8");
    expect(tierLabel({ tier: null, enchantment: 0 })).toBeNull();
  });
});

describe("price rows", () => {
  const prices = [
    price({ location: "caerleon", sellPriceMin: 5000, buyPriceMax: 4000 }),
    price({ location: "lymhurst", sellPriceMin: 4500, buyPriceMax: null }),
    price({ location: "black_market", sellPriceMin: 100, buyPriceMax: 4800 }),
    price({ location: "martlock", quality: 2, sellPriceMin: 10 }),
    price({ location: "thetford", retrievedAt: "2026-12-08T11:00:00.000Z" }),
  ];
  const rows = rowsForQuality(prices, 1);

  it("lists every city, with null for unknown lines", () => {
    expect(rows).toHaveLength(8);
    expect(rows.find((r) => r.location === "martlock")?.price).toBeNull();
  });

  it("finds the cheapest buy outside the Black Market and the best sell", () => {
    expect(cheapestBuy(rows)?.location).toBe("lymhurst");
    expect(bestSell(rows)?.location).toBe("black_market");
  });

  it("with every quality, keeps the best offers of each city and names their quality", () => {
    const mixed = [
      price({ location: "caerleon", quality: 1, sellPriceMin: 5000, buyPriceMax: 3000 }),
      price({ location: "caerleon", quality: 3, sellPriceMin: 4200, buyPriceMax: 3900 }),
      price({ location: "caerleon", quality: 4, sellPriceMin: null, buyPriceMax: 4100 }),
    ];
    const caerleon = rowsForQuality(mixed, ALL_QUALITIES).find((r) => r.location === "caerleon");
    expect(caerleon?.price?.sellPriceMin).toBe(4200);
    expect(caerleon?.sellQuality).toBe(3);
    expect(caerleon?.price?.buyPriceMax).toBe(4100);
    expect(caerleon?.buyQuality).toBe(4);
    const nowhere = rowsForQuality(mixed, ALL_QUALITIES).find((r) => r.location === "lymhurst");
    expect(nowhere).toEqual({
      location: "lymhurst",
      price: null,
      sellQuality: null,
      buyQuality: null,
    });
    // One quality: its own line, labelled with that quality.
    expect(rowsForQuality(mixed, 3).find((r) => r.location === "caerleon")?.buyQuality).toBe(3);
  });

  it("returns null when nothing is known", () => {
    const empty = rowsForQuality([], 1);
    expect(cheapestBuy(empty)).toBeNull();
    expect(bestSell(empty)).toBeNull();
    expect(lastRetrieved([])).toBeNull();
  });

  it("finds the latest retrieval", () => {
    expect(lastRetrieved(prices)).toBe("2026-12-08T11:00:00.000Z");
  });
});

describe("freshness", () => {
  const now = Date.parse("2026-12-08T12:00:00.000Z");

  it("classifies ages and unknown dates", () => {
    expect(freshnessOf("2026-12-08T11:30:00.000Z", now)).toBe("fresh");
    expect(freshnessOf("2026-12-08T01:00:00.000Z", now)).toBe("recent");
    expect(freshnessOf("2026-12-06T12:00:00.000Z", now)).toBe("old");
    expect(freshnessOf(null, now)).toBeNull();
    expect(freshnessOf("not a date", now)).toBeNull();
  });

  it("formats relative ages", () => {
    expect(formatAge("2026-12-08T09:00:00.000Z", "en-GB", now)).toBe("3 hours ago");
    expect(formatAge("2026-12-06T12:00:00.000Z", "fr-FR", now)).toBe("avant-hier");
    expect(formatAge(null, "fr-FR", now)).toBeNull();
  });

  it("refreshes automatically only when the cache is missing or older than 3 minutes", () => {
    expect(shouldAutoRefresh(null, now)).toBe(true);
    expect(shouldAutoRefresh("2026-12-08T11:58:30.000Z", now)).toBe(false);
    expect(shouldAutoRefresh("2026-12-08T11:55:00.000Z", now)).toBe(true);
  });
});

describe("history pivot", () => {
  it("builds one row per date and leaves missing cities absent", async () => {
    const { pivotHistory, seriesColor } = await import("./history");
    const rows = pivotHistory([
      {
        location: "caerleon",
        quality: 1,
        points: [
          { observedAt: "2026-12-02T00:00:00.000Z", avgPrice: 20, itemCount: 2 },
          { observedAt: "2026-12-01T00:00:00.000Z", avgPrice: 10, itemCount: 1 },
        ],
      },
      {
        location: "lymhurst",
        quality: 1,
        points: [{ observedAt: "2026-12-02T00:00:00.000Z", avgPrice: 30, itemCount: 3 }],
      },
    ]);
    expect(rows).toEqual([
      { observedAt: "2026-12-01T00:00:00.000Z", caerleon: 10 },
      { observedAt: "2026-12-02T00:00:00.000Z", caerleon: 20, lymhurst: 30 },
    ]);
    expect(seriesColor("bridgewatch")).toBe("var(--bn-series-1)");
    expect(seriesColor("black_market")).toBe("var(--bn-series-8)");
  });
});

describe("icon url", () => {
  it("targets the local icon scheme with an encoded id", async () => {
    const { iconUrl } = await import("./items");
    expect(iconUrl("T4_BAG@1", 2, true)).toBe("http://bnicon.localhost/T4_BAG%401?quality=2");
    expect(iconUrl("T4_BAG", 1, false)).toBe("bnicon://localhost/T4_BAG?quality=1");
  });
});
