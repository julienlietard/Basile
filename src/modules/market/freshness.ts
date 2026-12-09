export type Freshness = "fresh" | "recent" | "old";

const HOUR = 3_600_000;

/** Age class of an observation: under 1 h, under 24 h, older. `null` for unknown dates. */
export function freshnessOf(iso: string | null, now: number = Date.now()): Freshness | null {
  if (!iso) return null;
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return null;
  const age = Math.max(0, now - at);
  if (age < HOUR) return "fresh";
  if (age < 24 * HOUR) return "recent";
  return "old";
}

/** "il y a 3 heures" / "3 hours ago", localised by `Intl`. */
export function formatAge(
  iso: string | null,
  locale: string,
  now: number = Date.now(),
): string | null {
  if (!iso) return null;
  const at = Date.parse(iso);
  if (Number.isNaN(at)) return null;
  const seconds = Math.round((at - now) / 1000);
  const rtf = new Intl.RelativeTimeFormat(locale, { numeric: "auto" });
  const abs = Math.abs(seconds);
  if (abs < 60) return rtf.format(0, "minute");
  if (abs < 3600) return rtf.format(Math.round(seconds / 60), "minute");
  if (abs < 86_400) return rtf.format(Math.round(seconds / 3600), "hour");
  return rtf.format(Math.round(seconds / 86_400), "day");
}

/**
 * How often prices shown on screen are refreshed from the community API (one request per item
 * or build): community uploads arrive continuously, a few minutes is fresh enough.
 */
export const AUTO_REFRESH_MS = 3 * 60_000;

/** True when cached prices are old enough to be refreshed automatically. */
export function shouldAutoRefresh(retrievedAt: string | null, now: number = Date.now()): boolean {
  if (!retrievedAt) return true;
  const at = Date.parse(retrievedAt);
  return Number.isNaN(at) || now - at > AUTO_REFRESH_MS;
}
