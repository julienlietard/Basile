/**
 * Locale-aware formatting with `Intl`. Unknown values (`null`/`undefined`) are
 * returned as `null` so the caller shows an explicit "not provided" label —
 * never a misleading zero.
 */

/** Whole numbers by default; `fractionDigits` keeps up to that many decimals ("3,1"). */
export function formatNumber(
  value: number | null | undefined,
  locale: string,
  fractionDigits = 0,
): string | null {
  if (value === null || value === undefined || !Number.isFinite(value)) return null;
  return new Intl.NumberFormat(locale, { maximumFractionDigits: fractionDigits }).format(value);
}

export function formatPercent(ratio: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(
    ratio,
  );
}

export function formatDateTime(iso: string | null | undefined, locale: string): string | null {
  if (!iso) return null;
  const date = new Date(iso);
  if (Number.isNaN(date.getTime())) return null;
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeStyle: "short" }).format(date);
}

/** Formats a calendar date `YYYY-MM-DD` without any time-zone shift. */
export function formatCalendarDate(
  value: string | null | undefined,
  locale: string,
): string | null {
  if (!value) return null;
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [, y, m, d] = match;
  const date = new Date(Date.UTC(Number(y), Number(m) - 1, Number(d)));
  return new Intl.DateTimeFormat(locale, { dateStyle: "medium", timeZone: "UTC" }).format(date);
}

/** Whole days from today (local calendar) to a `YYYY-MM-DD` date; negative when past. */
export function daysUntil(value: string, today: Date = new Date()): number | null {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return null;
  const [, y, m, d] = match;
  const target = Date.UTC(Number(y), Number(m) - 1, Number(d));
  const base = Date.UTC(today.getFullYear(), today.getMonth(), today.getDate());
  return Math.round((target - base) / 86_400_000);
}

/** Progress ratio in [0, 1], or `null` when progress is not tracked. */
export function progressRatio(current: number | null, target: number | null): number | null {
  if (current === null || target === null || target <= 0) return null;
  return Math.min(1, Math.max(0, current / target));
}

/** Parses an integer typed by the user. Empty input = `null` (unknown), not zero. */
export function parseOptionalInteger(raw: string): number | null | "invalid" {
  // Accepts space-like thousands separators (fr-FR uses a narrow no-break space).
  // Commas/dots are rejected: they are ambiguous between locales (1,5 vs 1,500).
  const cleaned = raw.replace(/\s/g, ""); // JS \s includes U+00A0 and U+202F
  if (cleaned === "") return null;
  if (!/^\d+$/.test(cleaned)) return "invalid";
  const value = Number(cleaned);
  return Number.isSafeInteger(value) ? value : "invalid";
}
