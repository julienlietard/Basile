import type { MarketFees } from "@/core/contracts";

/** Defaults mirrored from `MarketFees::default()` in Rust (community-documented values). */
export const DEFAULT_MARKET_FEES: MarketFees = {
  premium: true,
  salesTaxPremiumPct: 4,
  salesTaxStandardPct: 8,
  setupFeePct: 2.5,
};

/** Parses a percentage typed with a dot or a comma. `null` when invalid or outside 0–50. */
export function parsePercent(raw: string): number | null {
  const cleaned = raw.trim().replace(",", ".");
  if (!/^\d{1,2}(\.\d{1,2})?$/.test(cleaned)) return null;
  const value = Number(cleaned);
  return value >= 0 && value <= 50 ? value : null;
}

export function percentText(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { maximumFractionDigits: 2, useGrouping: false }).format(
    value,
  );
}
