import { describe, expect, it } from "vitest";
import type { MarketFees, MarketPrice, RecipeView } from "@/core/contracts";
import {
  cheapestSellOrder,
  focusValue,
  outputPrice,
  presetBonus,
  returnRate,
  simulate,
  stationFee,
  type CraftInput,
} from "./logic";

const fees: MarketFees = {
  premium: true,
  salesTaxPremiumPct: 4,
  salesTaxStandardPct: 8,
  setupFeePct: 2.5,
};

const planks: RecipeView = {
  variant: 0,
  amount: 1,
  silver: 0,
  focus: 54,
  itemValue: 16,
  ingredients: [
    { itemId: "T4_WOOD", count: 2, returnable: true, item: null },
    { itemId: "T3_PLANKS", count: 1, returnable: true, item: null },
  ],
};

const input = (over: Partial<CraftInput> = {}): CraftInput => ({
  recipe: planks,
  crafts: 100,
  bonusPct: 18,
  unitPrice: (id) => (id === "T4_WOOD" ? 100 : 200),
  salePrice: 500,
  saleMode: "order",
  premium: true,
  fees,
  stationFeePer100: null,
  ...over,
});

describe("return rate", () => {
  it("follows the community production bonus figures", () => {
    expect(returnRate(presetBonus("royal", 0))).toBeCloseTo(0.1525, 4);
    expect(returnRate(presetBonus("refiningCity", 0))).toBeCloseTo(0.367, 3);
    expect(returnRate(presetBonus("refiningCity", 0) + 59)).toBeCloseTo(0.539, 3);
    expect(returnRate(0)).toBe(0);
    expect(returnRate(Number.NaN)).toBe(0);
  });
});

describe("simulation", () => {
  it("buys what is not given back and adds up a sale with its taxes", () => {
    const r = simulate(input());
    const wood = r.lines[0]!;
    expect(wood.total).toBe(200);
    expect(wood.returned).toBeCloseTo(200 * 0.1525, 1);
    expect(r.materialsCost).toBeCloseTo((200 * 100 + 100 * 200) * (1 - 0.152542), 0);
    expect(r.produced).toBe(100);
    expect(r.grossSale).toBe(50_000);
    expect(r.setupFee).toBe(1_250);
    expect(r.salesTax).toBe(2_000);
    expect(r.profit).toBeCloseTo(50_000 - 3_250 - r.materialsCost!, 6);
    expect(r.stationFee).toBeNull();
  });

  it("never totals a recipe with a missing price", () => {
    const r = simulate(input({ unitPrice: (id) => (id === "T4_WOOD" ? 100 : null) }));
    expect(r.missingPrices).toBe(1);
    expect(r.materialsCost).toBeNull();
    expect(r.profit).toBeNull();
  });

  it("leaves artefacts out of the return and counts the station fee when entered", () => {
    const withArtefact: RecipeView = {
      ...planks,
      ingredients: [
        ...planks.ingredients,
        { itemId: "ARTEFACT", count: 1, returnable: false, item: null },
      ],
    };
    const r = simulate(input({ recipe: withArtefact, stationFeePer100: 400 }));
    expect(r.lines[2]!.returned).toBe(0);
    expect(r.lines[2]!.toBuy).toBe(100);
    expect(r.stationFee).toBeCloseTo(stationFee(16, 400) * 100, 6);
    expect(stationFee(16, 400)).toBeCloseTo(7.2, 6);
  });

  it("values focus by the extra profit it brings per point spent", () => {
    const v = focusValue(input())!;
    expect(v.focusUsed).toBe(5_400);
    expect(v.extraProfit).toBeGreaterThan(0);
    expect(v.perPoint).toBeCloseTo(v.extraProfit / 5_400, 6);
    expect(focusValue(input({ recipe: { ...planks, focus: null } }))).toBeNull();
  });
});

describe("prices", () => {
  const p = (
    location: MarketPrice["location"],
    sell: number | null,
    buy: number | null,
    quality = 1,
  ) =>
    ({
      location,
      quality,
      sellPriceMin: sell,
      sellPriceMinAt: null,
      sellPriceMax: null,
      sellPriceMaxAt: null,
      buyPriceMin: null,
      buyPriceMinAt: null,
      buyPriceMax: buy,
      buyPriceMaxAt: null,
      provider: "aodp",
      retrievedAt: "2026-12-09T10:00:00.000Z",
    }) satisfies MarketPrice;

  it("buys from the cheapest city (never the Black Market) or the chosen one", () => {
    const prices = [p("caerleon", 120, null), p("lymhurst", 100, null), p("black_market", 10, 50)];
    expect(cheapestSellOrder(prices, null)?.location).toBe("lymhurst");
    expect(cheapestSellOrder(prices, "caerleon")?.sellPriceMin).toBe(120);
    expect(cheapestSellOrder([p("caerleon", 5, null, 2)], null)).toBeNull();
  });

  it("sells through an order or instantly to a buy order", () => {
    const prices = [p("caerleon", 500, 420)];
    expect(outputPrice(prices, "caerleon", "order")).toBe(500);
    expect(outputPrice(prices, "caerleon", "instant")).toBe(420);
    expect(outputPrice(prices, "lymhurst", "order")).toBeNull();
  });
});
