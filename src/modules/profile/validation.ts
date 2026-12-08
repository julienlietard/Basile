import type { ProfileInput, Region } from "@/core/contracts";

/** Mirrors `src-tauri/src/domain/profile.rs` limits. The backend validates again. */
export const PROFILE_LIMITS = {
  characterName: 64,
  guildName: 64,
  externalCharacterId: 64,
  notes: 2000,
} as const;

export interface ProfileFormValues {
  characterName: string;
  region: Region;
  guildName: string;
  externalCharacterId: string;
  notes: string;
}

export type ProfileFormErrors = Partial<
  Record<keyof ProfileFormValues, { key: "required" } | { key: "tooLong"; max: number }>
>;

const emptyToNull = (v: string) => (v.trim() === "" ? null : v.trim());

export function validateProfile(values: ProfileFormValues): {
  errors: ProfileFormErrors;
  input: ProfileInput | null;
} {
  const errors: ProfileFormErrors = {};
  const name = values.characterName.trim();
  if (name === "") errors.characterName = { key: "required" };

  for (const field of ["characterName", "guildName", "externalCharacterId", "notes"] as const) {
    const max = PROFILE_LIMITS[field];
    if (!errors[field] && [...values[field].trim()].length > max)
      errors[field] = { key: "tooLong", max };
  }

  if (Object.keys(errors).length > 0) return { errors, input: null };
  return {
    errors,
    input: {
      characterName: name,
      region: values.region,
      guildName: emptyToNull(values.guildName),
      externalCharacterId: emptyToNull(values.externalCharacterId),
      notes: emptyToNull(values.notes),
    },
  };
}
