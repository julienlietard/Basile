import type { CatalogItem, MarketFees, MarketPrice, RecipeView } from "@/core/contracts";

/**
 * Production bonus (percent) that sets the resource return rate. Community figures, not
 * published by the game: a royal city gives 18; a city specialised in the refining (+40) or in
 * the crafted family (+15) adds to it; focus adds 59.
 */
export const PRODUCTION_BONUS = { base: 18, refiningCity: 40, craftingCity: 15, focus: 59 };

export const BONUS_PRESETS = ["royal", "refiningCity", "craftingCity", "custom"] as const;
export type BonusPreset = (typeof BONUS_PRESETS)[number];

export function presetBonus(preset: BonusPreset, custom: number): number {
  switch (preset) {
    case "royal":
      return PRODUCTION_BONUS.base;
    case "refiningCity":
      return PRODUCTION_BONUS.base + PRODUCTION_BONUS.refiningCity;
    case "craftingCity":
      return PRODUCTION_BONUS.base + PRODUCTION_BONUS.craftingCity;
    case "custom":
      return custom;
  }
}

/** Share of returnable resources given back: 1 − 1 / (1 + bonus). 18 % → 15.3 %. */
export function returnRate(bonusPct: number): number {
  if (!Number.isFinite(bonusPct) || bonusPct <= 0) return 0;
  return 1 - 1 / (1 + bonusPct / 100);
}

/**
 * Station usage fee of one craft: the game uses nutrition = item value × 0.1125, and the
 * station owner asks a price per 100 nutrition (community formula).
 */
export function stationFee(itemValue: number, feePer100Nutrition: number): number {
  return (itemValue * 0.1125 * feePer100Nutrition) / 100;
}

/** Cities where resources can be bought (the Black Market only buys). */
export function cheapestSellOrder(prices: MarketPrice[], city: string | null): MarketPrice | null {
  let best: MarketPrice | null = null;
  for (const p of prices) {
    if (p.quality !== 1 || p.sellPriceMin === null || p.location === "black_market") continue;
    if (city !== null && p.location !== city) continue;
    if (best === null || p.sellPriceMin < (best.sellPriceMin ?? Infinity)) best = p;
  }
  return best;
}

export type OutputMode = "order" | "instant";

/** What one output unit sells for in a city: its lowest sell order, or its best buy order. */
export function outputPrice(prices: MarketPrice[], city: string, mode: OutputMode): number | null {
  const line = prices.find((p) => p.location === city && p.quality === 1);
  return (mode === "order" ? line?.sellPriceMin : line?.buyPriceMax) ?? null;
}

export interface IngredientLine {
  itemId: string;
  item: CatalogItem | null;
  returnable: boolean;
  /** Needed for all crafts, before returns. */
  total: number;
  /** Expected average given back (fractional). */
  returned: number;
  toBuy: number;
  unitPrice: number | null;
  cost: number | null;
}

export interface CraftInput {
  recipe: RecipeView;
  crafts: number;
  bonusPct: number;
  /** Unit purchase price of each ingredient (`null` = unknown). */
  unitPrice: (itemId: string) => number | null;
  /** Unit price of the crafted item, `null` = unknown. */
  salePrice: number | null;
  saleMode: OutputMode;
  premium: boolean;
  fees: MarketFees;
  /** Silver per 100 nutrition at the station, `null` = not entered. */
  stationFeePer100: number | null;
}

export interface CraftResult {
  returnRate: number;
  lines: IngredientLine[];
  /** `null` while one ingredient has no price: never a partial total shown as complete. */
  materialsCost: number | null;
  missingPrices: number;
  /** `null` when the fee per nutrition is not entered or the item value is unknown. */
  stationFee: number | null;
  gameSilver: number;
  produced: number;
  grossSale: number | null;
  setupFee: number;
  salesTax: number;
  netSale: number | null;
  /** Net sale − materials − game silver − station fee (when known). */
  profit: number | null;
  profitPerItem: number | null;
}

export function simulate(input: CraftInput): CraftResult {
  const { recipe, crafts } = input;
  const rate = returnRate(input.bonusPct);
  const lines: IngredientLine[] = recipe.ingredients.map((ingredient) => {
    const total = ingredient.count * crafts;
    const returned = ingredient.returnable ? total * rate : 0;
    const toBuy = total - returned;
    const unitPrice = input.unitPrice(ingredient.itemId);
    return {
      itemId: ingredient.itemId,
      item: ingredient.item,
      returnable: ingredient.returnable,
      total,
      returned,
      toBuy,
      unitPrice,
      cost: unitPrice === null ? null : unitPrice * toBuy,
    };
  });
  const missingPrices = lines.filter((l) => l.cost === null).length;
  const materialsCost = missingPrices > 0 ? null : lines.reduce((sum, l) => sum + (l.cost ?? 0), 0);
  const fee =
    input.stationFeePer100 === null || recipe.itemValue === null
      ? null
      : stationFee(recipe.itemValue, input.stationFeePer100) * crafts;
  const gameSilver = recipe.silver * crafts;

  const produced = recipe.amount * crafts;
  const grossSale = input.salePrice === null ? null : input.salePrice * produced;
  const salesTaxPct = input.premium
    ? input.fees.salesTaxPremiumPct
    : input.fees.salesTaxStandardPct;
  const setupFee =
    grossSale !== null && input.saleMode === "order"
      ? (grossSale * input.fees.setupFeePct) / 100
      : 0;
  const salesTax = grossSale === null ? 0 : (grossSale * salesTaxPct) / 100;
  const netSale = grossSale === null ? null : grossSale - setupFee - salesTax;
  const profit =
    netSale === null || materialsCost === null
      ? null
      : netSale - materialsCost - gameSilver - (fee ?? 0);
  return {
    returnRate: rate,
    lines,
    materialsCost,
    missingPrices,
    stationFee: fee,
    gameSilver,
    produced,
    grossSale,
    setupFee,
    salesTax,
    netSale,
    profit,
    profitPerItem: profit === null || produced === 0 ? null : profit / produced,
  };
}

/**
 * What focus is worth here: the extra profit it brings (more resources returned) divided by
 * the focus spent. `null` when a price is missing or the recipe has no focus cost.
 */
export function focusValue(
  input: CraftInput,
): { extraProfit: number; focusUsed: number; perPoint: number } | null {
  if (input.recipe.focus === null) return null;
  const without = simulate(input).profit;
  const withFocus = simulate({
    ...input,
    bonusPct: input.bonusPct + PRODUCTION_BONUS.focus,
  }).profit;
  if (without === null || withFocus === null) return null;
  const focusUsed = input.recipe.focus * input.crafts;
  const extraProfit = withFocus - without;
  return { extraProfit, focusUsed, perPoint: focusUsed > 0 ? extraProfit / focusUsed : 0 };
}
