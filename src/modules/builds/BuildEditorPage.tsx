import { useState, type FormEvent } from "react";
import { ArrowLeft } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate, useParams, useSearchParams } from "react-router";
import {
  BUILD_CONTENTS,
  GROUP_SIZES,
  type Build,
  type BuildContent,
  type EquipmentSlot,
  type GroupSize,
} from "@/core/contracts";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { Panel, PanelHeader } from "@/components/ui/Panel";
import { EmptyState, ErrorState, LoadingState } from "@/components/feedback/States";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { toAppError } from "@/core/ipc/invoke";
import { toast } from "@/core/stores/toast";
import { useBuild, useCreateBuild, useEquipmentReady, useUpdateBuild } from "./api";
import { CatalogGate } from "./CatalogGate";
import { ItemPickerDialog } from "./ItemPickerDialog";
import { Loadout, SlotTile } from "./Loadout";
import {
  draftFromBuild,
  initialBuildValues,
  isTwoHanded,
  placeItem,
  validateBuild,
  type BuildFieldError,
  type BuildFormErrors,
  type BuildFormValues,
  type DraftSlots,
} from "./logic";
import { useWornBuild } from "./useWornBuild";
import { isMetaStart } from "@/modules/meta/logic";

function BackLink() {
  const { t } = useTranslation();
  return (
    <Link
      to="/builds"
      className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-fg-secondary hover:text-fg [&_svg]:size-4"
    >
      <ArrowLeft aria-hidden />
      {t("builds.editor.back")}
    </Link>
  );
}

/** Starting point of a new build (from the gear worn in game). */
interface EditorStart {
  name: string;
  draft: DraftSlots;
  content?: BuildContent;
  groupSize?: GroupSize;
}

function Editor({ build, start }: { build: Build | null; start?: EditorStart }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const errorMessage = useErrorMessage();
  const create = useCreateBuild();
  const update = useUpdateBuild();
  const { ready } = useEquipmentReady();
  const [values, setValues] = useState<BuildFormValues>(() => ({
    ...initialBuildValues(build),
    ...(start ? { name: start.name } : {}),
    ...(start?.content ? { content: start.content } : {}),
    ...(start?.groupSize ? { groupSize: start.groupSize } : {}),
  }));
  const [draft, setDraft] = useState<DraftSlots>(() => start?.draft ?? draftFromBuild(build));
  const [errors, setErrors] = useState<BuildFormErrors>({});
  const [picking, setPicking] = useState<EquipmentSlot | null>(null);
  const pending = create.isPending || update.isPending;

  const twoHanded = isTwoHanded(Object.values(draft));
  const set = <K extends keyof BuildFormValues>(key: K, value: BuildFormValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));
  const message = (e: BuildFieldError | undefined) => {
    if (!e) return undefined;
    return e.key === "tooLong" ? t("validation.tooLong", { max: e.max }) : t(`validation.${e.key}`);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const { errors: found, input } = validateBuild(values, draft);
    setErrors(found);
    if (!input) return;
    const onError = (e: unknown) => toast.error(errorMessage(e));
    if (build) {
      update.mutate(
        { id: build.id, input },
        {
          onSuccess: (saved) => {
            toast.success(t("builds.toast.updated"));
            void navigate(`/builds/${saved.id}`);
          },
          onError,
        },
      );
    } else {
      create.mutate(input, {
        onSuccess: (saved) => {
          toast.success(t("builds.toast.created"));
          void navigate(`/builds/${saved.id}`);
        },
        onError,
      });
    }
  };

  return (
    <form onSubmit={onSubmit} noValidate>
      <PageHeader title={t(build ? "builds.editor.editTitle" : "builds.editor.createTitle")} />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Panel className="pb-5">
          <PanelHeader title={t("builds.editor.equipment")} />
          <p className="-mt-1 px-5 pb-4 text-[13px] text-fg-muted">
            {t("builds.editor.equipmentHint")}
          </p>
          {!ready && <CatalogGate className="px-5 pt-0" />}
          <div className="px-5">
            <Loadout
              label={t("builds.editor.equipment")}
              renderSlot={(slot) => {
                const current = draft[slot];
                const blocked = slot === "off_hand" && twoHanded;
                return (
                  <SlotTile
                    slot={slot}
                    item={current?.item ?? null}
                    itemId={current?.itemId ?? null}
                    quality={current?.quality ?? null}
                    blocked={blocked}
                    footer={
                      blocked ? null : (
                        <>
                          <Button
                            size="sm"
                            variant={current ? "ghost" : "secondary"}
                            disabled={!ready}
                            onClick={() => setPicking(slot)}
                            aria-label={`${t(current ? "builds.editor.change" : "builds.editor.choose")} — ${t(`builds.slots.${slot}`)}`}
                          >
                            {t(current ? "builds.editor.change" : "builds.editor.choose")}
                          </Button>
                          {current && (
                            <Button
                              size="sm"
                              variant="ghost"
                              onClick={() =>
                                setDraft((d) => {
                                  const next = { ...d };
                                  delete next[slot];
                                  return next;
                                })
                              }
                              aria-label={`${t("builds.editor.remove")} — ${t(`builds.slots.${slot}`)}`}
                            >
                              {t("builds.editor.remove")}
                            </Button>
                          )}
                        </>
                      )
                    }
                  />
                );
              }}
            />
          </div>
        </Panel>

        <Panel className="flex flex-col gap-4 p-5 lg:sticky lg:top-6">
          <h2 className="text-[13px] font-semibold text-fg-secondary">
            {t("builds.editor.general")}
          </h2>
          <Field label={t("builds.editor.name")} error={message(errors.name)}>
            {(p) => (
              <Input
                {...p}
                autoFocus={!build}
                autoComplete="off"
                value={values.name}
                onChange={(e) => set("name", e.target.value)}
              />
            )}
          </Field>
          <div className="grid grid-cols-2 gap-3">
            <Field label={t("builds.content")}>
              {(p) => (
                <Select
                  {...p}
                  value={values.content}
                  onChange={(e) => set("content", e.target.value as BuildContent)}
                >
                  {BUILD_CONTENTS.map((c) => (
                    <option key={c} value={c}>
                      {t(`builds.contents.${c}`)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label={t("builds.groupSize")}>
              {(p) => (
                <Select
                  {...p}
                  value={values.groupSize}
                  onChange={(e) => set("groupSize", e.target.value as GroupSize | "")}
                >
                  <option value="">{t("builds.groupNone")}</option>
                  {GROUP_SIZES.map((g) => (
                    <option key={g} value={g}>
                      {t(`builds.groups.${g}`)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          <Field
            label={t("builds.editor.tags")}
            optional
            hint={t("builds.editor.tagsHint")}
            error={message(errors.tags)}
          >
            {(p) => (
              <Input
                {...p}
                autoComplete="off"
                value={values.tags}
                onChange={(e) => set("tags", e.target.value)}
              />
            )}
          </Field>
          <Field
            label={t("builds.editor.notes")}
            optional
            hint={t("builds.editor.notesHint")}
            error={message(errors.notes)}
          >
            {(p) => (
              <Textarea
                {...p}
                rows={5}
                value={values.notes}
                onChange={(e) => set("notes", e.target.value)}
              />
            )}
          </Field>
          <div className="flex justify-end gap-2 pt-1">
            <Button
              variant="ghost"
              onClick={() => void navigate(build ? `/builds/${build.id}` : "/builds")}
            >
              {t("builds.editor.cancel")}
            </Button>
            <Button type="submit" variant="primary" disabled={pending}>
              {pending ? t("common.saving") : build ? t("common.save") : t("common.create")}
            </Button>
          </div>
        </Panel>
      </div>

      <ItemPickerDialog
        key={picking ?? "closed"}
        slot={picking}
        initialQuality={picking ? (draft[picking]?.quality ?? 1) : 1}
        onClose={() => setPicking(null)}
        onPick={(item, quality) => {
          if (picking) setDraft((d) => placeItem(d, picking, item, quality));
          setPicking(null);
        }}
      />
    </form>
  );
}

export function BuildCreatePage() {
  const { t } = useTranslation();
  const [params] = useSearchParams();
  const fromGear = params.get("from") === "gear";
  const worn = useWornBuild();
  // From a meta build (killboard statistics or a guide): passed in the navigation state.
  const { state: routeState } = useLocation();
  const fromMeta = isMetaStart(routeState) ? routeState.metaStart : undefined;
  if (fromGear && worn.isLoading) {
    return (
      <Page>
        <BackLink />
        <LoadingState />
      </Page>
    );
  }
  // Waits for the gear before the editor starts: its fields are filled once, at mount.
  const start = fromMeta
    ? fromMeta
    : fromGear && worn.draft
      ? {
          draft: worn.draft,
          name: t("buildsFromGear.defaultName", { name: worn.characterName ?? "" }),
        }
      : undefined;
  return (
    <Page>
      <BackLink />
      {fromGear && !worn.draft && (
        <p role="status" className="mb-4 text-[13px] text-fg-muted">
          {t("buildsFromGear.nothingWorn")}
        </p>
      )}
      <Editor build={null} start={start} />
    </Page>
  );
}

export function BuildEditPage() {
  const { t } = useTranslation();
  const { buildId = "" } = useParams();
  const build = useBuild(buildId);
  return (
    <Page>
      <BackLink />
      {build.isLoading ? (
        <LoadingState />
      ) : build.error ? (
        toAppError(build.error).code === "not_found" ? (
          <EmptyState
            title={t("builds.detail.notFoundTitle")}
            body={t("builds.detail.notFoundBody")}
          />
        ) : (
          <ErrorState error={build.error} onRetry={() => void build.refetch()} />
        )
      ) : build.data ? (
        <Editor key={build.data.id} build={build.data} />
      ) : null}
    </Page>
  );
}
