import { describe, expect, it } from "vitest";
import { parsePercent, percentText } from "./fees";

describe("parsePercent", () => {
  it("accepts dots and commas within 0–50", () => {
    expect(parsePercent("2,5")).toBe(2.5);
    expect(parsePercent(" 4 ")).toBe(4);
    expect(parsePercent("0")).toBe(0);
    expect(parsePercent("50")).toBe(50);
  });

  it("rejects empty, negative, too large or malformed values", () => {
    for (const raw of ["", "-1", "51", "4%", "2.555", "abc", "1e1"]) {
      expect(parsePercent(raw)).toBeNull();
    }
  });

  it("formats with the locale decimal separator", () => {
    expect(percentText(2.5, "fr-FR")).toBe("2,5");
    expect(percentText(2.5, "en-GB")).toBe("2.5");
  });
});
