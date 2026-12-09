import { useEffect, useRef, useState } from "react";
import { AUTO_REFRESH_MS, shouldAutoRefresh } from "./freshness";

/** Re-checks the age of what is on screen this often, so open pages keep refreshing. */
const CHECK_EVERY_MS = 30_000;

/**
 * Runs `refresh` when the data under `key` is missing or older than AUTO_REFRESH_MS: on opening,
 * then again while the page stays open. Never more than one attempt per key per period, even
 * when a refresh fails (the provider is not hammered).
 */
export function useAutoRefresh(
  key: string | null,
  retrievedAt: string | null | undefined,
  ready: boolean,
  refresh: () => unknown,
) {
  const lastAttempt = useRef(new Map<string, number>());
  const [tick, setTick] = useState(0);

  useEffect(() => {
    const timer = window.setInterval(() => setTick((t) => t + 1), CHECK_EVERY_MS);
    return () => window.clearInterval(timer);
  }, []);

  useEffect(() => {
    if (!key || !ready) return;
    const now = Date.now();
    if (now - (lastAttempt.current.get(key) ?? 0) < AUTO_REFRESH_MS) return;
    if (!shouldAutoRefresh(retrievedAt ?? null, now)) return;
    lastAttempt.current.set(key, now);
    refresh();
  }, [key, ready, retrievedAt, refresh, tick]);
}
