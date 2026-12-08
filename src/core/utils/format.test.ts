import { describe, expect, it } from "vitest";
import {
  daysUntil,
  formatCalendarDate,
  formatDateTime,
  formatNumber,
  parseOptionalInteger,
  progressRatio,
} from "./format";

describe("formatNumber", () => {
  it("returns null for unknown values instead of zero", () => {
    expect(formatNumber(null, "fr-FR")).toBeNull();
    expect(formatNumber(undefined, "fr-FR")).toBeNull();
    expect(formatNumber(Number.NaN, "fr-FR")).toBeNull();
  });

  it("formats real zero and locale grouping", () => {
    expect(formatNumber(0, "en-GB")).toBe("0");
    expect(formatNumber(1_250_000, "en-GB")).toBe("1,250,000");
    // fr-FR groups with a narrow no-break space.
    expect(formatNumber(1_250_000, "fr-FR")?.replace(/\s/g, " ")).toBe("1 250 000");
  });
});

describe("dates", () => {
  it("formats calendar dates without time-zone shift", () => {
    expect(formatCalendarDate("2026-01-01", "en-GB")).toBe("1 Jan 2026");
    expect(formatCalendarDate("not-a-date", "en-GB")).toBeNull();
    expect(formatCalendarDate(null, "en-GB")).toBeNull();
  });

  it("returns null for missing or invalid instants", () => {
    expect(formatDateTime(null, "fr-FR")).toBeNull();
    expect(formatDateTime("garbage", "fr-FR")).toBeNull();
    expect(formatDateTime("2026-12-08T10:00:00.000Z", "fr-FR")).toContain("2026");
  });

  it("counts days relative to the local calendar", () => {
    const today = new Date(2026, 11, 8, 23, 30);
    expect(daysUntil("2026-12-08", today)).toBe(0);
    expect(daysUntil("2026-12-10", today)).toBe(2);
    expect(daysUntil("2026-12-01", today)).toBe(-7);
  });
});

describe("progressRatio", () => {
  it("is null when progress is not tracked", () => {
    expect(progressRatio(null, 10)).toBeNull();
    expect(progressRatio(5, null)).toBeNull();
  });

  it("clamps to [0, 1]", () => {
    expect(progressRatio(5, 10)).toBe(0.5);
    expect(progressRatio(15, 10)).toBe(1);
  });
});

describe("parseOptionalInteger", () => {
  it("maps empty input to null (unknown), not zero", () => {
    expect(parseOptionalInteger("")).toBeNull();
    expect(parseOptionalInteger("   ")).toBeNull();
  });

  it("accepts space-grouped integers and rejects ambiguous input", () => {
    expect(parseOptionalInteger("1 000 000")).toBe(1_000_000);
    expect(parseOptionalInteger("1 000")).toBe(1000);
    expect(parseOptionalInteger("0")).toBe(0);
    expect(parseOptionalInteger("1,5")).toBe("invalid");
    expect(parseOptionalInteger("-3")).toBe("invalid");
    expect(parseOptionalInteger("abc")).toBe("invalid");
  });
});
