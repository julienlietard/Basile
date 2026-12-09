import { describe, expect, it } from "vitest";
import { entryTotal, today, validateNetWorth, type NetWorthFormValues } from "./validation";

const values: NetWorthFormValues = {
  recordedOn: "2026-12-09",
  liquidSilver: "1 500 000",
  assetsEstimate: "",
  note: "  ",
};

describe("validateNetWorth", () => {
  it("parses amounts with spaces and keeps unknown assets as null", () => {
    const { input } = validateNetWorth(values);
    expect(input).toEqual({
      recordedOn: "2026-12-09",
      liquidSilver: 1_500_000,
      assetsEstimate: null,
      note: null,
    });
  });

  it("requires silver and a valid date, rejects bad numbers", () => {
    expect(validateNetWorth({ ...values, liquidSilver: "" }).errors.liquidSilver).toEqual({
      key: "required",
    });
    expect(validateNetWorth({ ...values, recordedOn: "2026-02-30" }).errors.recordedOn).toEqual({
      key: "invalidDate",
    });
    expect(validateNetWorth({ ...values, assetsEstimate: "1,5" }).errors.assetsEstimate).toEqual({
      key: "invalidNumber",
    });
    expect(
      validateNetWorth({ ...values, liquidSilver: "2000000000000" }).errors.liquidSilver,
    ).toEqual({ key: "amountTooLarge" });
  });

  it("formats today as a local calendar date and sums totals", () => {
    expect(today(new Date(2026, 0, 5))).toBe("2026-01-05");
    expect(entryTotal({ liquidSilver: 10, assetsEstimate: null })).toBe(10);
    expect(entryTotal({ liquidSilver: 10, assetsEstimate: 5 })).toBe(15);
  });
});
