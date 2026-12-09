import type {
  EntryInput,
  NewTrackInput,
  ProgressionTrack,
  TrackInput,
  TrackKind,
} from "@/core/contracts";
import { parseOptionalInteger } from "@/core/utils/format";
import { today } from "@/modules/networth/validation";

/** Mirrors `src-tauri/src/domain/progression.rs`. The backend validates again. */
export const PROGRESSION_LIMITS = { name: 80, notes: 1000, note: 300, level: 120 } as const;

export type ProgressionFieldError =
  | { key: "required" }
  | { key: "tooLong"; max: number }
  | { key: "invalidLevel" }
  | { key: "invalidTargetLevel" }
  | { key: "invalidDate" };

export interface TrackFormValues {
  name: string;
  kind: TrackKind;
  targetLevel: string;
  currentLevel: string;
  notes: string;
}

export type TrackFormErrors = Partial<Record<keyof TrackFormValues, ProgressionFieldError>>;

export function initialTrackValues(track: ProgressionTrack | null): TrackFormValues {
  return {
    name: track?.name ?? "",
    kind: track?.kind ?? "specialization",
    targetLevel: track?.targetLevel?.toString() ?? "",
    currentLevel: "",
    notes: track?.notes ?? "",
  };
}

function level(raw: string, min: number): number | null | "invalid" {
  const value = parseOptionalInteger(raw);
  if (value === "invalid") return "invalid";
  if (value === null) return null;
  return value < min || value > PROGRESSION_LIMITS.level ? "invalid" : value;
}

function text(raw: string, max: number, required: boolean) {
  const trimmed = raw.trim();
  if (required && !trimmed) return { error: { key: "required" } as const };
  if ([...trimmed].length > max) return { error: { key: "tooLong", max } as const };
  return { value: trimmed === "" ? null : trimmed };
}

/** `currentLevel` is only used on creation (it records the first entry, dated today). */
export function validateTrack(
  values: TrackFormValues,
  now: Date = new Date(),
): { errors: TrackFormErrors; input: NewTrackInput | null } {
  const errors: TrackFormErrors = {};
  const name = text(values.name, PROGRESSION_LIMITS.name, true);
  if (name.error) errors.name = name.error;
  const notes = text(values.notes, PROGRESSION_LIMITS.notes, false);
  if (notes.error) errors.notes = notes.error;
  const target = level(values.targetLevel, 1);
  if (target === "invalid") errors.targetLevel = { key: "invalidTargetLevel" };
  const current = level(values.currentLevel, 0);
  if (current === "invalid") errors.currentLevel = { key: "invalidLevel" };

  if (Object.keys(errors).length > 0 || target === "invalid" || current === "invalid") {
    return { errors, input: null };
  }
  const track: TrackInput = {
    name: name.value ?? "",
    kind: values.kind,
    targetLevel: target,
    notes: notes.value ?? null,
  };
  return {
    errors,
    input: {
      ...track,
      initial: current === null ? null : { recordedOn: today(now), level: current, note: null },
    },
  };
}

export interface EntryFormValues {
  recordedOn: string;
  level: string;
  note: string;
}

export type EntryFormErrors = Partial<Record<keyof EntryFormValues, ProgressionFieldError>>;

export function initialEntryValues(track: ProgressionTrack): EntryFormValues {
  return { recordedOn: today(), level: track.entries.at(-1)?.level.toString() ?? "", note: "" };
}

export function validateEntry(values: EntryFormValues): {
  errors: EntryFormErrors;
  input: EntryInput | null;
} {
  const errors: EntryFormErrors = {};
  if (!/^\d{4}-\d{2}-\d{2}$/.test(values.recordedOn.trim()))
    errors.recordedOn = { key: "invalidDate" };
  const value = level(values.level, 0);
  if (value === null) errors.level = { key: "required" };
  else if (value === "invalid") errors.level = { key: "invalidLevel" };
  const note = text(values.note, PROGRESSION_LIMITS.note, false);
  if (note.error) errors.note = note.error;
  if (Object.keys(errors).length > 0 || value === null || value === "invalid") {
    return { errors, input: null };
  }
  return {
    errors,
    input: { recordedOn: values.recordedOn.trim(), level: value, note: note.value ?? null },
  };
}

export function currentLevel(track: ProgressionTrack): number | null {
  return track.entries.at(-1)?.level ?? null;
}
