import type { GoalCategory, GoalInput } from "@/core/contracts";
import { parseOptionalInteger } from "@/core/utils/format";

/** Mirrors `src-tauri/src/domain/goal.rs`. The backend validates again. */
export const GOAL_LIMITS = { title: 120, description: 2000 } as const;

export interface GoalFormValues {
  title: string;
  description: string;
  category: GoalCategory;
  progressCurrent: string;
  progressTarget: string;
  dueDate: string;
}

export type GoalFieldError =
  | { key: "required" }
  | { key: "tooLong"; max: number }
  | { key: "invalidNumber" }
  | { key: "targetRequired" }
  | { key: "targetPositive" }
  | { key: "invalidDate" };

export type GoalFormErrors = Partial<Record<keyof GoalFormValues, GoalFieldError>>;

function isValidCalendarDate(value: string): boolean {
  const match = /^(\d{4})-(\d{2})-(\d{2})$/.exec(value);
  if (!match) return false;
  const [, y, m, d] = match.map(Number) as [number, number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

export function validateGoal(values: GoalFormValues): {
  errors: GoalFormErrors;
  input: GoalInput | null;
} {
  const errors: GoalFormErrors = {};
  const title = values.title.trim();
  const description = values.description.trim();

  if (title === "") errors.title = { key: "required" };
  else if ([...title].length > GOAL_LIMITS.title)
    errors.title = { key: "tooLong", max: GOAL_LIMITS.title };
  if ([...description].length > GOAL_LIMITS.description)
    errors.description = { key: "tooLong", max: GOAL_LIMITS.description };

  const current = parseOptionalInteger(values.progressCurrent);
  const target = parseOptionalInteger(values.progressTarget);
  if (current === "invalid") errors.progressCurrent = { key: "invalidNumber" };
  if (target === "invalid") errors.progressTarget = { key: "invalidNumber" };
  else if (target === 0) errors.progressTarget = { key: "targetPositive" };
  else if (target === null && current !== null && current !== "invalid")
    errors.progressTarget = { key: "targetRequired" };

  const dueDate = values.dueDate.trim();
  if (dueDate !== "" && !isValidCalendarDate(dueDate)) errors.dueDate = { key: "invalidDate" };

  if (Object.keys(errors).length > 0) return { errors, input: null };
  return {
    errors,
    input: {
      title,
      description: description === "" ? null : description,
      category: values.category,
      progressCurrent: current === "invalid" ? null : current,
      progressTarget: target === "invalid" ? null : target,
      dueDate: dueDate === "" ? null : dueDate,
    },
  };
}
