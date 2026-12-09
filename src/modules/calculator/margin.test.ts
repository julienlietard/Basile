import { describe, expect, it } from "vitest";
import type { MarketFees } from "@/core/contracts";
import { computeMargin, type MarginInput } from "./margin";

const fees: MarketFees = {
  premium: true,
  salesTaxPremiumPct: 4,
  salesTaxStandardPct: 8,
  setupFeePct: 2.5,
};

const base: MarginInput = {
  buyPrice: 1000,
  buyMode: "instant",
  sellPrice: 1500,
  sellMode: "instant",
  quantity: 10,
  otherCosts: null,
  premium: true,
};

describe("computeMargin", () => {
  it("instant flip with Premium pays only the sales tax", () => {
    const r = computeMargin(base, fees)!;
    expect(r.purchase).toBe(10_000);
    expect(r.buySetupFee).toBe(0);
    expect(r.sellSetupFee).toBe(0);
    expect(r.salesTax).toBe(600);
    expect(r.netRevenue).toBe(14_400);
    expect(r.profit).toBe(4_400);
    expect(r.profitPerUnit).toBe(440);
    expect(r.margin).toBeCloseTo(0.44);
  });

  it("orders add the setup fee on both sides, and no Premium doubles the tax", () => {
    const r = computeMargin(
      { ...base, buyMode: "order", sellMode: "order", premium: false, otherCosts: 500 },
      fees,
    )!;
    expect(r.buySetupFee).toBe(250);
    expect(r.sellSetupFee).toBe(375);
    expect(r.salesTax).toBe(1_200);
    expect(r.totalCost).toBe(10_750);
    expect(r.profit).toBe(15_000 - 375 - 1_200 - 10_750);
    expect(r.salesTaxPct).toBe(8);
  });

  it("reports losses as negative profit", () => {
    const r = computeMargin({ ...base, sellPrice: 1000 }, fees)!;
    expect(r.profit).toBe(-400);
  });

  it("returns null while a required value is missing, never zero", () => {
    expect(computeMargin({ ...base, buyPrice: null }, fees)).toBeNull();
    expect(computeMargin({ ...base, sellPrice: null }, fees)).toBeNull();
    expect(computeMargin({ ...base, quantity: null }, fees)).toBeNull();
    expect(computeMargin({ ...base, quantity: 0 }, fees)).toBeNull();
  });

  it("has no margin ratio when nothing was spent", () => {
    expect(computeMargin({ ...base, buyPrice: 0 }, fees)!.margin).toBeNull();
  });
});
