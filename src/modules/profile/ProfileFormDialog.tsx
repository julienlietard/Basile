import { useState, type FormEvent } from "react";
import { useTranslation } from "react-i18next";
import { REGIONS, type Profile, type Region } from "@/core/contracts";
import { Button } from "@/components/ui/Button";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { toAppError } from "@/core/ipc/invoke";
import { toast } from "@/core/stores/toast";
import { useUiStore } from "@/core/stores/ui";
import { useSettings } from "@/modules/settings/api";
import { useCreateProfile, useUpdateProfile } from "./api";
import {
  PROFILE_LIMITS,
  validateProfile,
  type ProfileFormErrors,
  type ProfileFormValues,
} from "./validation";

function initialValues(profile: Profile | null, defaultRegion: Region): ProfileFormValues {
  return {
    characterName: profile?.characterName ?? "",
    region: profile?.region ?? defaultRegion,
    guildName: profile?.guildName ?? "",
    externalCharacterId: profile?.externalCharacterId ?? "",
    notes: profile?.notes ?? "",
  };
}

function ProfileForm({ profile, onDone }: { profile: Profile | null; onDone: () => void }) {
  const { t } = useTranslation();
  const settings = useSettings();
  const [values, setValues] = useState(() =>
    initialValues(profile, settings.data?.defaultRegion ?? "europe"),
  );
  const [errors, setErrors] = useState<ProfileFormErrors>({});
  const create = useCreateProfile();
  const update = useUpdateProfile();
  const errorMessage = useErrorMessage();
  const pending = create.isPending || update.isPending;

  const set = <K extends keyof ProfileFormValues>(key: K, value: ProfileFormValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  const errorText = (field: keyof ProfileFormValues) => {
    const e = errors[field];
    if (!e) return undefined;
    return e.key === "required"
      ? t("validation.required")
      : t("validation.tooLong", { max: e.max });
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const { errors: found, input } = validateProfile(values);
    setErrors(found);
    if (!input) return;
    const callbacks = {
      onSuccess: () => {
        toast.success(t(profile ? "profiles.toast.updated" : "profiles.toast.created"));
        onDone();
      },
      onError: (e: unknown) => {
        const err = toAppError(e);
        if (err.code === "validation" && err.field === "characterName") {
          setErrors({ characterName: { key: "required" } });
        }
        toast.error(errorMessage(e));
      },
    };
    if (profile) update.mutate({ id: profile.id, input }, callbacks);
    else create.mutate(input, callbacks);
  };

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <div className="grid grid-cols-[1fr_180px] gap-3">
        <Field label={t("profiles.fields.characterName")} error={errorText("characterName")}>
          {(p) => (
            <Input
              {...p}
              autoFocus
              autoComplete="off"
              spellCheck={false}
              maxLength={PROFILE_LIMITS.characterName + 10}
              value={values.characterName}
              onChange={(e) => set("characterName", e.target.value)}
            />
          )}
        </Field>
        <Field label={t("profiles.fields.region")}>
          {(p) => (
            <Select
              {...p}
              value={values.region}
              onChange={(e) => set("region", e.target.value as Region)}
            >
              {REGIONS.map((r) => (
                <option key={r} value={r}>
                  {t(`regions.${r}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
      </div>
      <Field label={t("profiles.fields.guildName")} optional error={errorText("guildName")}>
        {(p) => (
          <Input
            {...p}
            autoComplete="off"
            value={values.guildName}
            onChange={(e) => set("guildName", e.target.value)}
          />
        )}
      </Field>
      <Field
        label={t("profiles.fields.externalCharacterId")}
        optional
        hint={t("profiles.externalIdHint")}
        error={errorText("externalCharacterId")}
      >
        {(p) => (
          <Input
            {...p}
            autoComplete="off"
            spellCheck={false}
            value={values.externalCharacterId}
            onChange={(e) => set("externalCharacterId", e.target.value)}
          />
        )}
      </Field>
      <Field label={t("profiles.fields.notes")} optional error={errorText("notes")}>
        {(p) => (
          <Textarea {...p} value={values.notes} onChange={(e) => set("notes", e.target.value)} />
        )}
      </Field>
      <div className="mt-1 flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? t("common.saving") : profile ? t("common.save") : t("common.create")}
        </Button>
      </div>
    </form>
  );
}

/** Global profile dialog, opened through the UI store from any screen. */
export function ProfileFormDialog() {
  const { t } = useTranslation();
  const state = useUiStore((s) => s.profileDialog);
  const open = useUiStore((s) => s.openProfileDialog);
  const profile = state?.mode === "edit" ? state.profile : null;
  const close = () => open(null);

  return (
    <Dialog
      open={state !== null}
      onOpenChange={(o) => !o && close()}
      title={t(profile ? "profiles.editTitle" : "profiles.createTitle")}
      description={t("profiles.formDescription")}
    >
      {state && <ProfileForm key={profile?.id ?? "new"} profile={profile} onDone={close} />}
    </Dialog>
  );
}
