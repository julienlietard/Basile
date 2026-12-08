import { describe, expect, it } from "vitest";
import { validateGoal, type GoalFormValues } from "./validation";
import { validateProfile } from "@/modules/profile/validation";

const base: GoalFormValues = {
  title: "  Réunir 1M silver ",
  description: "",
  category: "economy",
  progressCurrent: "",
  progressTarget: "",
  dueDate: "",
};

describe("validateGoal", () => {
  it("normalises a valid goal; empty fields stay unknown", () => {
    const { input } = validateGoal(base);
    expect(input).toEqual({
      title: "Réunir 1M silver",
      description: null,
      category: "economy",
      progressCurrent: null,
      progressTarget: null,
      dueDate: null,
    });
  });

  it("requires a title", () => {
    expect(validateGoal({ ...base, title: "  " }).errors.title).toEqual({ key: "required" });
  });

  it("requires a target when a current value is given", () => {
    expect(validateGoal({ ...base, progressCurrent: "10" }).errors.progressTarget).toEqual({
      key: "targetRequired",
    });
    expect(validateGoal({ ...base, progressTarget: "0" }).errors.progressTarget).toEqual({
      key: "targetPositive",
    });
  });

  it("rejects impossible dates", () => {
    expect(validateGoal({ ...base, dueDate: "2026-02-30" }).errors.dueDate).toEqual({
      key: "invalidDate",
    });
    expect(validateGoal({ ...base, dueDate: "2026-02-28" }).input?.dueDate).toBe("2026-02-28");
  });
});

describe("validateProfile", () => {
  it("trims values and maps blanks to null", () => {
    const { input } = validateProfile({
      characterName: " Basilus ",
      region: "asia",
      guildName: " ",
      externalCharacterId: "",
      notes: "",
    });
    expect(input).toEqual({
      characterName: "Basilus",
      region: "asia",
      guildName: null,
      externalCharacterId: null,
      notes: null,
    });
  });

  it("enforces required name and length limits", () => {
    const empty = validateProfile({
      characterName: "",
      region: "europe",
      guildName: "",
      externalCharacterId: "",
      notes: "",
    });
    expect(empty.errors.characterName).toEqual({ key: "required" });
    const long = validateProfile({
      characterName: "x".repeat(65),
      region: "europe",
      guildName: "",
      externalCharacterId: "",
      notes: "",
    });
    expect(long.errors.characterName).toEqual({ key: "tooLong", max: 64 });
  });
});
