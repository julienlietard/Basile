import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { GOAL_CATEGORIES, type Goal, type GoalCategory } from "@/core/contracts";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { toast } from "@/core/stores/toast";
import { useUiStore } from "@/core/stores/ui";
import { useActiveProfile } from "@/modules/profile/api";
import { useCreateGoal, useUpdateGoal } from "./api";
import {
  validateGoal,
  type GoalFieldError,
  type GoalFormErrors,
  type GoalFormValues,
} from "./validation";

function initialValues(goal: Goal | null): GoalFormValues {
  return {
    title: goal?.title ?? "",
    description: goal?.description ?? "",
    category: goal?.category ?? "progression",
    progressCurrent: goal?.progressCurrent?.toString() ?? "",
    progressTarget: goal?.progressTarget?.toString() ?? "",
    dueDate: goal?.dueDate ?? "",
  };
}

function GoalForm({
  goal,
  profileId,
  onDone,
}: {
  goal: Goal | null;
  profileId: string;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const [values, setValues] = useState(() => initialValues(goal));
  const [errors, setErrors] = useState<GoalFormErrors>({});
  const create = useCreateGoal();
  const update = useUpdateGoal();
  const errorMessage = useErrorMessage();
  const pending = create.isPending || update.isPending;

  const set = <K extends keyof GoalFormValues>(key: K, value: GoalFormValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  const message = (e: GoalFieldError | undefined) => {
    if (!e) return undefined;
    return e.key === "tooLong" ? t("validation.tooLong", { max: e.max }) : t(`validation.${e.key}`);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const { errors: found, input } = validateGoal(values);
    setErrors(found);
    if (!input) return;
    const callbacks = {
      onSuccess: () => {
        toast.success(t(goal ? "goals.toast.updated" : "goals.toast.created"));
        onDone();
      },
      onError: (e: unknown) => toast.error(errorMessage(e)),
    };
    if (goal) update.mutate({ id: goal.id, input }, callbacks);
    else create.mutate({ profileId, input }, callbacks);
  };

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <Field label={t("goals.fields.title")} error={message(errors.title)}>
        {(p) => (
          <Input
            {...p}
            autoFocus
            autoComplete="off"
            value={values.title}
            onChange={(e) => set("title", e.target.value)}
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("goals.fields.category")}>
          {(p) => (
            <Select
              {...p}
              value={values.category}
              onChange={(e) => set("category", e.target.value as GoalCategory)}
            >
              {GOAL_CATEGORIES.map((c) => (
                <option key={c} value={c}>
                  {t(`categories.${c}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field label={t("goals.fields.dueDate")} optional error={message(errors.dueDate)}>
          {(p) => (
            <Input
              {...p}
              type="date"
              className="[color-scheme:dark]"
              value={values.dueDate}
              onChange={(e) => set("dueDate", e.target.value)}
            />
          )}
        </Field>
      </div>
      <div className="grid grid-cols-2 gap-3">
        <Field
          label={t("goals.fields.progressCurrent")}
          optional
          error={message(errors.progressCurrent)}
        >
          {(p) => (
            <Input
              {...p}
              inputMode="numeric"
              className="tabular"
              value={values.progressCurrent}
              onChange={(e) => set("progressCurrent", e.target.value)}
            />
          )}
        </Field>
        <Field
          label={t("goals.fields.progressTarget")}
          optional
          error={message(errors.progressTarget)}
        >
          {(p) => (
            <Input
              {...p}
              inputMode="numeric"
              className="tabular"
              value={values.progressTarget}
              onChange={(e) => set("progressTarget", e.target.value)}
            />
          )}
        </Field>
      </div>
      <p className="-mt-2 text-[13px] text-fg-muted">{t("goals.progressHint")}</p>
      <Field label={t("goals.fields.description")} optional error={message(errors.description)}>
        {(p) => (
          <Textarea
            {...p}
            value={values.description}
            onChange={(e) => set("description", e.target.value)}
          />
        )}
      </Field>
      <div className="mt-1 flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? t("common.saving") : goal ? t("common.save") : t("common.create")}
        </Button>
      </div>
    </form>
  );
}

/** Global goal dialog for the active profile, opened through the UI store. */
export function GoalFormDialog() {
  const { t } = useTranslation();
  const state = useUiStore((s) => s.goalDialog);
  const open = useUiStore((s) => s.openGoalDialog);
  const { profile } = useActiveProfile();
  const goal = state?.mode === "edit" ? state.goal : null;
  const profileId = goal?.profileId ?? profile?.id ?? null;
  const close = () => open(null);

  return (
    <Dialog
      open={state !== null && profileId !== null}
      onOpenChange={(o) => !o && close()}
      title={t(goal ? "goals.editTitle" : "goals.createTitle")}
    >
      {state && profileId && (
        <GoalForm key={goal?.id ?? "new"} goal={goal} profileId={profileId} onDone={close} />
      )}
    </Dialog>
  );
}
