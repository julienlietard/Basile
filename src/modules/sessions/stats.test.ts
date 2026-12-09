import { describe, expect, it } from "vitest";
import type { GameSession } from "@/core/contracts";
import { durationMs, famePerHour, hoursMinutes, isOngoing } from "./stats";

const session = (minutes: number, fame: number | null): GameSession => ({
  id: "s",
  startedAt: "2026-12-09T17:00:00.000Z",
  lastActivityAt: new Date(Date.parse("2026-12-09T17:00:00.000Z") + minutes * 60_000).toISOString(),
  fameGained: fame,
  silverNet: 0,
  silverLooted: 0,
  loot: [],
  lootValue: 0,
  lootUnknown: 0,
});

describe("session figures", () => {
  it("gives duration and fame per hour, never a rate from a few minutes", () => {
    expect(durationMs(session(80, 0))).toBe(80 * 60_000);
    expect(hoursMinutes(durationMs(session(80, 0)))).toEqual({ h: 1, m: 20 });
    expect(famePerHour(session(30, 6_683))).toBe(13_366);
    expect(famePerHour(session(2, 6_683))).toBeNull();
    expect(famePerHour(session(60, null))).toBeNull();
  });

  it("is ongoing until 30 minutes without activity", () => {
    const s = session(0, 0);
    const last = Date.parse(s.lastActivityAt);
    expect(isOngoing(s, last + 29 * 60_000)).toBe(true);
    expect(isOngoing(s, last + 31 * 60_000)).toBe(false);
  });
});
