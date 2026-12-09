import type { MarketFees } from "@/core/contracts";

export type BuyMode = "instant" | "order";
export type SellMode = "instant" | "order";

export interface MarginInput {
  buyPrice: number | null;
  buyMode: BuyMode;
  sellPrice: number | null;
  sellMode: SellMode;
  quantity: number | null;
  /** Total of other costs (transport, repairs). `null` = none entered. */
  otherCosts: number | null;
  premium: boolean;
}

export interface MarginResult {
  purchase: number;
  buySetupFee: number;
  otherCosts: number;
  totalCost: number;
  grossRevenue: number;
  sellSetupFee: number;
  salesTax: number;
  netRevenue: number;
  profit: number;
  profitPerUnit: number;
  /** Profit / total cost; `null` when the cost is zero. */
  margin: number | null;
  salesTaxPct: number;
  setupFeePct: number;
}

/**
 * Albion market rules as configured by the user:
 * - placing a buy or sell order costs the setup fee on the order value;
 * - every sale pays the sales tax (reduced with Premium);
 * - instant trades against existing orders pay no setup fee.
 * Returns `null` while a required value is missing: never a misleading zero.
 */
export function computeMargin(input: MarginInput, fees: MarketFees): MarginResult | null {
  const { buyPrice, sellPrice, quantity } = input;
  if (buyPrice === null || sellPrice === null || quantity === null || quantity <= 0) return null;

  const salesTaxPct = input.premium ? fees.salesTaxPremiumPct : fees.salesTaxStandardPct;
  const setupFeePct = fees.setupFeePct;

  const purchase = buyPrice * quantity;
  const buySetupFee = input.buyMode === "order" ? (purchase * setupFeePct) / 100 : 0;
  const otherCosts = input.otherCosts ?? 0;
  const totalCost = purchase + buySetupFee + otherCosts;

  const grossRevenue = sellPrice * quantity;
  const sellSetupFee = input.sellMode === "order" ? (grossRevenue * setupFeePct) / 100 : 0;
  const salesTax = (grossRevenue * salesTaxPct) / 100;
  const netRevenue = grossRevenue - sellSetupFee - salesTax;

  const profit = netRevenue - totalCost;
  return {
    purchase,
    buySetupFee,
    otherCosts,
    totalCost,
    grossRevenue,
    sellSetupFee,
    salesTax,
    netRevenue,
    profit,
    profitPerUnit: profit / quantity,
    margin: totalCost > 0 ? profit / totalCost : null,
    salesTaxPct,
    setupFeePct,
  };
}
