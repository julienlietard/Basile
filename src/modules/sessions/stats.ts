import type { GameSession } from "@/core/contracts";

/** A session is over after this long without activity (same rule as the backend). */
export const SESSION_IDLE_MS = 30 * 60_000;

export function durationMs(s: Pick<GameSession, "startedAt" | "lastActivityAt">): number {
  const start = Date.parse(s.startedAt);
  const end = Date.parse(s.lastActivityAt);
  return Number.isNaN(start) || Number.isNaN(end) ? 0 : Math.max(0, end - start);
}

/** Still being played: something happened in the game less than SESSION_IDLE_MS ago. */
export function isOngoing(s: Pick<GameSession, "lastActivityAt">, now: number = Date.now()) {
  const last = Date.parse(s.lastActivityAt);
  return !Number.isNaN(last) && now - last < SESSION_IDLE_MS;
}

/**
 * Fame per hour, or `null` when it would mislead: unknown fame, or a session too short for a
 * rate (under 5 minutes, a single kill would read as a huge hourly figure).
 */
export function famePerHour(s: GameSession): number | null {
  const ms = durationMs(s);
  if (s.fameGained === null || ms < 5 * 60_000) return null;
  return Math.round((s.fameGained * 3_600_000) / ms);
}

/** Hours and minutes of a duration, for "1 h 20 min" / "12 min". */
export function hoursMinutes(ms: number): { h: number; m: number } {
  const total = Math.round(ms / 60_000);
  return { h: Math.floor(total / 60), m: total % 60 };
}
