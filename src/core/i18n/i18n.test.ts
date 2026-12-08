import { describe, expect, it } from "vitest";
import { detectLanguage } from ".";
import { enGB } from "./locales/en-GB";
import { frFR } from "./locales/fr-FR";

function keys(value: unknown, prefix = ""): string[] {
  if (typeof value !== "object" || value === null || Array.isArray(value)) return [prefix];
  return Object.entries(value).flatMap(([k, v]) => keys(v, prefix ? `${prefix}.${k}` : k));
}

describe("translations", () => {
  it("French and English define exactly the same keys", () => {
    expect(keys(enGB).sort()).toEqual(keys(frFR).sort());
  });

  it("has no empty strings", () => {
    const strings = (v: unknown): string[] =>
      typeof v === "string"
        ? [v]
        : typeof v === "object" && v
          ? Object.values(v).flatMap(strings)
          : [];
    for (const s of [...strings(frFR), ...strings(enGB)]) expect(s.trim()).not.toBe("");
  });
});

describe("detectLanguage", () => {
  it("picks French for French systems and English otherwise", () => {
    expect(detectLanguage("fr-FR")).toBe("fr-FR");
    expect(detectLanguage("fr-CA")).toBe("fr-FR");
    expect(detectLanguage("de-DE")).toBe("en-GB");
    expect(detectLanguage(undefined)).toBe("en-GB");
  });
});
