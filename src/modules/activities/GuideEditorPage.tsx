import { useDeferredValue, useState, type FormEvent } from "react";
import { ArrowLeft, ListPlus, X } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useLocation, useNavigate, useParams } from "react-router";
import type { Activity, ActivityGuide } from "@/core/contracts";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { Panel } from "@/components/ui/Panel";
import { EmptyState, ErrorState, LoadingState } from "@/components/feedback/States";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { toAppError } from "@/core/ipc/invoke";
import { toast } from "@/core/stores/toast";
import { useBuilds } from "@/modules/builds/api";
import { fold } from "@/modules/builds/logic";
import { useWorld } from "@/modules/world/api";
import { searchZones } from "@/modules/world/logic";
import { ZoneDot } from "@/modules/world/ZoneDot";
import { useCreateGuide, useGuide, useUpdateGuide } from "./api";
import {
  ACTIVITY_FAMILIES,
  FAMILIES,
  LINKS_MAX,
  initialGuideValues,
  isGuideStart,
  localToday,
  validateGuide,
  type GuideFieldError,
  type GuideFormErrors,
  type GuideFormValues,
  type GuideStart,
} from "./logic";

function BackLink({ to }: { to: string }) {
  const { t } = useTranslation();
  return (
    <Link
      to={to}
      className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-fg-secondary hover:text-fg [&_svg]:size-4"
    >
      <ArrowLeft aria-hidden />
      {t("activities.back")}
    </Link>
  );
}

const sectionTitle = "text-[13px] font-semibold text-fg-secondary";

function BuildLinks({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const { t } = useTranslation();
  const builds = useBuilds();
  const [text, setText] = useState("");
  const all = builds.data ?? [];
  const words = fold(text).split(/\s+/).filter(Boolean);
  const shown = all.filter((b) => {
    const name = fold([b.name, ...b.tags].join(" "));
    return words.every((w) => name.includes(w));
  });
  const toggle = (id: string, on: boolean) =>
    onChange(on ? [...value, id] : value.filter((v) => v !== id));
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className={sectionTitle}>{t("activities.editor.builds")}</legend>
      {all.length === 0 ? (
        <p className="text-[12.5px] text-fg-muted">{t("activities.editor.noBuilds")}</p>
      ) : (
        <>
          {all.length > 6 && (
            <Input
              type="search"
              aria-label={t("activities.editor.buildSearch")}
              placeholder={t("activities.editor.buildSearch")}
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          )}
          <ul className="flex max-h-56 flex-col overflow-y-auto">
            {shown.map((b) => {
              const checked = value.includes(b.id);
              return (
                <li key={b.id}>
                  <label className="flex cursor-pointer items-center gap-2.5 rounded-control px-2 py-1 text-[13px] text-fg hover:bg-surface-hover">
                    <input
                      type="checkbox"
                      className="size-4 shrink-0 accent-(--bn-primary-fill)"
                      checked={checked}
                      disabled={!checked && value.length >= LINKS_MAX}
                      onChange={(e) => toggle(b.id, e.target.checked)}
                    />
                    <span className="min-w-0 flex-1 truncate">{b.name}</span>
                  </label>
                </li>
              );
            })}
          </ul>
        </>
      )}
    </fieldset>
  );
}

function ZoneLinks({ value, onChange }: { value: string[]; onChange: (ids: string[]) => void }) {
  const { t } = useTranslation();
  const world = useWorld();
  const [text, setText] = useState("");
  const deferred = useDeferredValue(text);
  const zones = world.data?.zones ?? [];
  const byId = new Map(zones.map((z) => [z.zoneId, z]));
  const hits = searchZones(zones, deferred, 6).filter((z) => !value.includes(z.zoneId));
  return (
    <fieldset className="flex flex-col gap-2">
      <legend className={sectionTitle}>{t("activities.editor.zones")}</legend>
      {value.length > 0 && (
        <ul className="flex flex-wrap gap-1.5" aria-label={t("activities.editor.zonesChosen")}>
          {value.map((id) => {
            const zone = byId.get(id);
            const name = zone?.name ?? t("activities.detail.unknownZone", { id });
            return (
              <li
                key={id}
                className="inline-flex h-7 items-center gap-1.5 rounded-full border border-line bg-surface-raised pr-1 pl-2.5 text-[12.5px] text-fg"
              >
                {zone && <ZoneDot pvp={zone.pvp} />}
                {name}
                <button
                  type="button"
                  className="flex size-5 items-center justify-center rounded-full text-fg-muted hover:bg-surface-hover hover:text-fg"
                  aria-label={t("activities.editor.removeZone", { name })}
                  onClick={() => onChange(value.filter((v) => v !== id))}
                >
                  <X className="size-3.5" aria-hidden />
                </button>
              </li>
            );
          })}
        </ul>
      )}
      {zones.length === 0 ? (
        world.isLoading ? null : (
          <p className="text-[12.5px] text-fg-muted">
            {t("activities.editor.noMap")}{" "}
            <Link to="/world" className="text-primary underline-offset-2 hover:underline">
              {t("nav.world")}
            </Link>
          </p>
        )
      ) : (
        <>
          <Input
            type="search"
            aria-label={t("activities.editor.zoneSearch")}
            placeholder={t("activities.editor.zoneSearchPlaceholder")}
            value={text}
            disabled={value.length >= LINKS_MAX}
            onChange={(e) => setText(e.target.value)}
          />
          {hits.length > 0 && (
            <ul className="flex flex-col">
              {hits.map((z) => (
                <li key={z.zoneId}>
                  <button
                    type="button"
                    className="flex w-full items-center gap-2 rounded-control px-2 py-1 text-left text-[13px] text-fg hover:bg-surface-hover"
                    onClick={() => {
                      onChange([...value, z.zoneId]);
                      setText("");
                    }}
                  >
                    <ZoneDot pvp={z.pvp} />
                    {z.name}
                  </button>
                </li>
              ))}
            </ul>
          )}
        </>
      )}
    </fieldset>
  );
}

function Editor({ guide, start }: { guide: ActivityGuide | null; start?: GuideStart }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const errorMessage = useErrorMessage();
  const create = useCreateGuide();
  const update = useUpdateGuide();
  const [values, setValues] = useState<GuideFormValues>(() => ({
    ...initialGuideValues(guide, start?.activity),
    ...(start?.zoneIds ? { zoneIds: start.zoneIds } : {}),
    ...(start?.buildIds ? { buildIds: start.buildIds } : {}),
  }));
  const [errors, setErrors] = useState<GuideFormErrors>({});
  const pending = create.isPending || update.isPending;
  const set = <K extends keyof GuideFormValues>(key: K, value: GuideFormValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));
  const message = (e: GuideFieldError | undefined) => {
    if (!e) return undefined;
    switch (e.key) {
      case "tooLong":
        return t("validation.tooLong", { max: e.max });
      case "tooManySteps":
        return t("activities.editor.tooManySteps", { max: e.max });
      case "stepTooLong":
        return t("activities.editor.stepTooLong", { max: e.max });
      case "futureDate":
        return t("activities.editor.futureDate");
      default:
        return t(`validation.${e.key}`);
    }
  };

  const insertTemplate = () => {
    const template = (["preparation", "steps", "traps", "loot"] as const)
      .map((k) => `# ${t(`activities.template.${k}`)}\n`)
      .join("\n");
    set("body", values.body.trim() ? `${values.body.trimEnd()}\n\n${template}` : template);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const { errors: found, input } = validateGuide(values);
    setErrors(found);
    if (!input) return;
    const onError = (e: unknown) => toast.error(errorMessage(e));
    const onSuccess = (saved: ActivityGuide) => {
      toast.success(t(guide ? "activities.toast.updated" : "activities.toast.created"));
      void navigate(`/activities/${saved.id}`);
    };
    if (guide) update.mutate({ id: guide.id, input }, { onSuccess, onError });
    else create.mutate(input, { onSuccess, onError });
  };

  return (
    <form onSubmit={onSubmit} noValidate>
      <PageHeader
        title={t(guide ? "activities.editor.editTitle" : "activities.editor.createTitle")}
      />
      <div className="grid items-start gap-6 lg:grid-cols-[minmax(0,1fr)_340px]">
        <Panel className="flex flex-col gap-4 p-5">
          <div className="grid gap-3 sm:grid-cols-[minmax(0,1fr)_220px]">
            <Field label={t("activities.editor.title")} error={message(errors.title)}>
              {(p) => (
                <Input
                  {...p}
                  autoFocus={!guide}
                  autoComplete="off"
                  placeholder={t("activities.editor.titlePlaceholder")}
                  value={values.title}
                  onChange={(e) => set("title", e.target.value)}
                />
              )}
            </Field>
            <Field label={t("activities.editor.activity")}>
              {(p) => (
                <Select
                  {...p}
                  value={values.activity}
                  onChange={(e) => set("activity", e.target.value as Activity)}
                >
                  {FAMILIES.map((family) => (
                    <optgroup key={family} label={t(`activities.families.${family}`)}>
                      {ACTIVITY_FAMILIES[family].map((a) => (
                        <option key={a} value={a}>
                          {t(`activities.kinds.${a}`)}
                        </option>
                      ))}
                    </optgroup>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          <Field
            label={t("activities.editor.summary")}
            optional
            hint={t("activities.editor.summaryHint")}
            error={message(errors.summary)}
          >
            {(p) => (
              <Input
                {...p}
                autoComplete="off"
                value={values.summary}
                onChange={(e) => set("summary", e.target.value)}
              />
            )}
          </Field>
          <Field
            label={t("activities.editor.body")}
            optional
            hint={t("activities.editor.bodyHint")}
            error={message(errors.body)}
          >
            {(p) => (
              <Textarea
                {...p}
                rows={16}
                value={values.body}
                onChange={(e) => set("body", e.target.value)}
              />
            )}
          </Field>
          <div className="-mt-2">
            <Button size="sm" variant="ghost" onClick={insertTemplate}>
              <ListPlus />
              {t("activities.editor.template")}
            </Button>
          </div>
          <Field
            label={t("activities.editor.checklist")}
            optional
            hint={t("activities.editor.checklistHint")}
            error={message(errors.checklist)}
          >
            {(p) => (
              <Textarea
                {...p}
                rows={5}
                placeholder={t("activities.editor.checklistPlaceholder")}
                value={values.checklist}
                onChange={(e) => set("checklist", e.target.value)}
              />
            )}
          </Field>
        </Panel>

        <Panel className="flex flex-col gap-5 p-5 lg:sticky lg:top-6">
          <div className="flex items-end gap-2">
            <Field
              label={t("activities.editor.verifiedOn")}
              optional
              error={message(errors.verifiedOn)}
              className="flex-1"
            >
              {(p) => (
                <Input
                  {...p}
                  type="date"
                  max={localToday()}
                  value={values.verifiedOn}
                  onChange={(e) => set("verifiedOn", e.target.value)}
                />
              )}
            </Field>
            <Button className="mb-px" onClick={() => set("verifiedOn", localToday())}>
              {t("activities.editor.today")}
            </Button>
          </div>
          <p className="-mt-3 text-[12.5px] text-fg-muted">{t("activities.editor.verifiedHint")}</p>
          <Field
            label={t("activities.editor.tags")}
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
            label={t("activities.editor.source")}
            optional
            hint={t("activities.editor.sourceHint")}
            error={message(errors.source)}
          >
            {(p) => (
              <Input
                {...p}
                autoComplete="off"
                value={values.source}
                onChange={(e) => set("source", e.target.value)}
              />
            )}
          </Field>
          <BuildLinks value={values.buildIds} onChange={(ids) => set("buildIds", ids)} />
          <ZoneLinks value={values.zoneIds} onChange={(ids) => set("zoneIds", ids)} />
          <div className="flex justify-end gap-2 pt-1">
            <Button
              variant="ghost"
              onClick={() => void navigate(guide ? `/activities/${guide.id}` : "/activities")}
            >
              {t("common.cancel")}
            </Button>
            <Button type="submit" variant="primary" disabled={pending}>
              {pending ? t("common.saving") : guide ? t("common.save") : t("common.create")}
            </Button>
          </div>
        </Panel>
      </div>
    </form>
  );
}

export function GuideCreatePage() {
  const { state } = useLocation();
  const start = isGuideStart(state) ? state.guideStart : undefined;
  return (
    <Page>
      <BackLink to="/activities" />
      <Editor guide={null} start={start} />
    </Page>
  );
}

export function GuideEditPage() {
  const { t } = useTranslation();
  const { guideId = "" } = useParams();
  const guide = useGuide(guideId);
  return (
    <Page>
      <BackLink to={`/activities/${guideId}`} />
      {guide.isLoading ? (
        <LoadingState />
      ) : guide.error ? (
        toAppError(guide.error).code === "not_found" ? (
          <EmptyState
            title={t("activities.detail.notFoundTitle")}
            body={t("activities.detail.notFoundBody")}
          />
        ) : (
          <ErrorState error={guide.error} onRetry={() => void guide.refetch()} />
        )
      ) : guide.data ? (
        <Editor key={guide.data.id} guide={guide.data} />
      ) : null}
    </Page>
  );
}
