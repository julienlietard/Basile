import { describe, expect, it } from "vitest";
import type { ProgressionTrack } from "@/core/contracts";
import {
  currentLevel,
  initialEntryValues,
  initialTrackValues,
  validateEntry,
  validateTrack,
} from "./validation";

const track: ProgressionTrack = {
  id: "t",
  profileId: "p",
  name: "Arc long",
  kind: "specialization",
  targetLevel: 100,
  notes: null,
  entries: [
    { id: "e1", trackId: "t", recordedOn: "2026-12-01", level: 20, note: null, createdAt: "" },
    { id: "e2", trackId: "t", recordedOn: "2026-12-05", level: 28, note: null, createdAt: "" },
  ],
  createdAt: "",
  updatedAt: "",
};

describe("progression validation", () => {
  it("creates a track with an optional first entry dated today", () => {
    const now = new Date(2026, 11, 9);
    const { input } = validateTrack(
      { ...initialTrackValues(null), name: "  Arc long ", targetLevel: "100", currentLevel: "35" },
      now,
    );
    expect(input).toEqual({
      name: "Arc long",
      kind: "specialization",
      targetLevel: 100,
      notes: null,
      initial: { recordedOn: "2026-12-09", level: 35, note: null },
    });
    const noLevel = validateTrack({ ...initialTrackValues(null), name: "x" }, now);
    expect(noLevel.input?.initial).toBeNull();
    expect(noLevel.input?.targetLevel).toBeNull();
  });

  it("rejects out-of-range levels and missing names", () => {
    const base = { ...initialTrackValues(null), name: "x" };
    expect(validateTrack({ ...base, targetLevel: "0" }).errors.targetLevel).toEqual({
      key: "invalidTargetLevel",
    });
    expect(validateTrack({ ...base, currentLevel: "121" }).errors.currentLevel).toEqual({
      key: "invalidLevel",
    });
    expect(validateTrack({ ...base, name: " " }).errors.name).toEqual({ key: "required" });
  });

  it("validates entries and proposes the last level", () => {
    expect(initialEntryValues(track).level).toBe("28");
    expect(currentLevel(track)).toBe(28);
    expect(validateEntry({ recordedOn: "2026-12-09", level: "", note: "" }).errors.level).toEqual({
      key: "required",
    });
    expect(validateEntry({ recordedOn: "2026-12-09", level: "0", note: " " }).input).toEqual({
      recordedOn: "2026-12-09",
      level: 0,
      note: null,
    });
    expect(validateEntry({ recordedOn: "hier", level: "3", note: "" }).errors.recordedOn).toEqual({
      key: "invalidDate",
    });
  });
});
