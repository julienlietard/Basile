import type { NetWorthEntry, NetWorthInput } from "@/core/contracts";
import { parseOptionalInteger } from "@/core/utils/format";

/** Mirrors `src-tauri/src/domain/net_worth.rs`. The backend validates again. */
export const NET_WORTH_LIMITS = { note: 500, amount: 1_000_000_000_000 } as const;

export interface NetWorthFormValues {
  recordedOn: string;
  liquidSilver: string;
  assetsEstimate: string;
  note: string;
}

export type NetWorthFieldError =
  | { key: "required" }
  | { key: "tooLong"; max: number }
  | { key: "invalidNumber" }
  | { key: "amountTooLarge" }
  | { key: "invalidDate" };

export type NetWorthFormErrors = Partial<Record<keyof NetWorthFormValues, NetWorthFieldError>>;

function isValidCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [, y, m, d] = match.map(Number) as [number, number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Today's local calendar date as `YYYY-MM-DD`. */
export function today(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export function initialValues(entry: NetWorthEntry | null): NetWorthFormValues {
  return {
    recordedOn: entry?.recordedOn ?? today(),
    liquidSilver: entry?.liquidSilver.toString() ?? "",
    assetsEstimate: entry?.assetsEstimate?.toString() ?? "",
    note: entry?.note ?? "",
  };
}

export function validateNetWorth(values: NetWorthFormValues): {
  errors: NetWorthFormErrors;
  input: NetWorthInput | null;
} {
  const errors: NetWorthFormErrors = {};
  const recordedOn = values.recordedOn.trim();
  if (recordedOn === "") errors.recordedOn = { key: "required" };
  else if (!isValidCalendarDate(recordedOn)) errors.recordedOn = { key: "invalidDate" };

  const silver = parseOptionalInteger(values.liquidSilver);
  if (silver === null) errors.liquidSilver = { key: "required" };
  else if (silver === "invalid") errors.liquidSilver = { key: "invalidNumber" };
  else if (silver > NET_WORTH_LIMITS.amount) errors.liquidSilver = { key: "amountTooLarge" };

  const assets = parseOptionalInteger(values.assetsEstimate);
  if (assets === "invalid") errors.assetsEstimate = { key: "invalidNumber" };
  else if (assets !== null && assets > NET_WORTH_LIMITS.amount)
    errors.assetsEstimate = { key: "amountTooLarge" };

  const note = values.note.trim();
  if ([...note].length > NET_WORTH_LIMITS.note)
    errors.note = { key: "tooLong", max: NET_WORTH_LIMITS.note };

  if (Object.keys(errors).length > 0 || typeof silver !== "number" || assets === "invalid") {
    return { errors, input: null };
  }
  return {
    errors,
    input: {
      recordedOn,
      liquidSilver: silver,
      assetsEstimate: assets,
      note: note === "" ? null : note,
    },
  };
}

/** Total of one entry: silver plus estimated assets when the user estimated them. */
export function entryTotal(entry: Pick<NetWorthEntry, "liquidSilver" | "assetsEstimate">): number {
  return entry.liquidSilver + (entry.assetsEstimate ?? 0);
}
