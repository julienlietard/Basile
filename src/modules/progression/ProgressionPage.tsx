import { useMemo, useState, type FormEvent } from "react";
import { MoreHorizontal, Pencil, Plus, Trash2, TrendingUp, UserRound, X } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ReferenceLine,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
  type TooltipValueType,
} from "recharts";
import { useTranslation } from "react-i18next";
import { TRACK_KINDS, type ProgressionTrack, type TrackKind } from "@/core/contracts";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog, Dialog } from "@/components/ui/Dialog";
import { Field, Input, Select, Textarea } from "@/components/ui/Field";
import { MenuContent, MenuItem, MenuRoot, MenuTrigger } from "@/components/ui/Menu";
import { Panel } from "@/components/ui/Panel";
import { Progress } from "@/components/ui/Progress";
import { EmptyState, ErrorState, LoadingState } from "@/components/feedback/States";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { toast } from "@/core/stores/toast";
import { useUiStore } from "@/core/stores/ui";
import { formatCalendarDate } from "@/core/utils/format";
import { useActiveProfile } from "@/modules/profile/api";
import {
  useAddEntry,
  useCreateTrack,
  useDeleteEntry,
  useDeleteTrack,
  useProgression,
  useUpdateTrack,
} from "./api";
import {
  currentLevel,
  initialEntryValues,
  initialTrackValues,
  validateEntry,
  validateTrack,
  type EntryFormErrors,
  type EntryFormValues,
  type ProgressionFieldError,
  type TrackFormErrors,
  type TrackFormValues,
} from "./validation";

type TrackDialog = { mode: "create" } | { mode: "edit"; track: ProgressionTrack } | null;

function useFieldMessage() {
  const { t } = useTranslation();
  return (e: ProgressionFieldError | undefined) => {
    if (!e) return undefined;
    return e.key === "tooLong" ? t("validation.tooLong", { max: e.max }) : t(`validation.${e.key}`);
  };
}

function TrackForm({
  track,
  profileId,
  onDone,
}: {
  track: ProgressionTrack | null;
  profileId: string;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const [values, setValues] = useState<TrackFormValues>(() => initialTrackValues(track));
  const [errors, setErrors] = useState<TrackFormErrors>({});
  const create = useCreateTrack();
  const update = useUpdateTrack();
  const errorMessage = useErrorMessage();
  const message = useFieldMessage();
  const pending = create.isPending || update.isPending;
  const set = <K extends keyof TrackFormValues>(key: K, value: TrackFormValues[K]) =>
    setValues((v) => ({ ...v, [key]: value }));

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const { errors: found, input } = validateTrack(values);
    setErrors(found);
    if (!input) return;
    const callbacks = {
      onSuccess: () => {
        toast.success(t(track ? "progression.toast.updated" : "progression.toast.created"));
        onDone();
      },
      onError: (e: unknown) => toast.error(errorMessage(e)),
    };
    if (track) {
      const { name, kind, targetLevel, notes } = input;
      update.mutate({ id: track.id, input: { name, kind, targetLevel, notes } }, callbacks);
    } else {
      create.mutate({ profileId, input }, callbacks);
    }
  };

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <Field label={t("progression.fields.name")} error={message(errors.name)}>
        {(p) => (
          <Input
            {...p}
            autoFocus
            autoComplete="off"
            placeholder={t("progression.namePlaceholder")}
            value={values.name}
            onChange={(e) => set("name", e.target.value)}
          />
        )}
      </Field>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("progression.fields.kind")}>
          {(p) => (
            <Select
              {...p}
              value={values.kind}
              onChange={(e) => set("kind", e.target.value as TrackKind)}
            >
              {TRACK_KINDS.map((k) => (
                <option key={k} value={k}>
                  {t(`progression.kinds.${k}`)}
                </option>
              ))}
            </Select>
          )}
        </Field>
        <Field
          label={t("progression.fields.targetLevel")}
          optional
          error={message(errors.targetLevel)}
        >
          {(p) => (
            <Input
              {...p}
              inputMode="numeric"
              autoComplete="off"
              className="tabular"
              value={values.targetLevel}
              onChange={(e) => set("targetLevel", e.target.value)}
            />
          )}
        </Field>
      </div>
      {!track && (
        <Field
          label={t("progression.fields.currentLevel")}
          optional
          hint={t("progression.currentLevelHint")}
          error={message(errors.currentLevel)}
        >
          {(p) => (
            <Input
              {...p}
              inputMode="numeric"
              autoComplete="off"
              className="tabular"
              value={values.currentLevel}
              onChange={(e) => set("currentLevel", e.target.value)}
            />
          )}
        </Field>
      )}
      <Field label={t("progression.fields.notes")} optional error={message(errors.notes)}>
        {(p) => (
          <Textarea {...p} value={values.notes} onChange={(e) => set("notes", e.target.value)} />
        )}
      </Field>
      <div className="mt-1 flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? t("common.saving") : track ? t("common.save") : t("common.create")}
        </Button>
      </div>
    </form>
  );
}

function EntryForm({ track, onDone }: { track: ProgressionTrack; onDone: () => void }) {
  const { t } = useTranslation();
  const [values, setValues] = useState<EntryFormValues>(() => initialEntryValues(track));
  const [errors, setErrors] = useState<EntryFormErrors>({});
  const add = useAddEntry();
  const errorMessage = useErrorMessage();
  const message = useFieldMessage();
  const set = (key: keyof EntryFormValues, value: string) =>
    setValues((v) => ({ ...v, [key]: value }));

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const { errors: found, input } = validateEntry(values);
    setErrors(found);
    if (!input) return;
    add.mutate(
      { trackId: track.id, input },
      {
        onSuccess: () => {
          toast.success(t("progression.toast.entryAdded"));
          onDone();
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    );
  };

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <p className="-mt-2 text-[13px] text-fg-secondary">{track.name}</p>
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("progression.fields.recordedOn")} error={message(errors.recordedOn)}>
          {(p) => (
            <Input
              {...p}
              type="date"
              className="[color-scheme:dark]"
              value={values.recordedOn}
              onChange={(e) => set("recordedOn", e.target.value)}
            />
          )}
        </Field>
        <Field
          label={t("progression.fields.level")}
          hint={t("progression.levelHint")}
          error={message(errors.level)}
        >
          {(p) => (
            <Input
              {...p}
              autoFocus
              inputMode="numeric"
              autoComplete="off"
              className="tabular"
              value={values.level}
              onChange={(e) => set("level", e.target.value)}
            />
          )}
        </Field>
      </div>
      <Field label={t("progression.fields.note")} optional error={message(errors.note)}>
        {(p) => <Input {...p} value={values.note} onChange={(e) => set("note", e.target.value)} />}
      </Field>
      <div className="mt-1 flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" variant="primary" disabled={add.isPending}>
          {add.isPending ? t("common.saving") : t("common.save")}
        </Button>
      </div>
    </form>
  );
}

function LevelTooltip({ active, payload }: TooltipContentProps<TooltipValueType, string | number>) {
  const { t, i18n } = useTranslation();
  const row = payload?.[0]?.payload as { recordedOn: string; level: number } | undefined;
  if (!active || !row) return null;
  return (
    <div className="rounded-control border border-line bg-surface-raised px-3 py-2 shadow-lg">
      <p className="text-[12px] text-fg-muted">
        {formatCalendarDate(row.recordedOn, i18n.language)}
      </p>
      <p className="tabular text-sm text-fg">{t("progression.level", { level: row.level })}</p>
    </div>
  );
}

function LevelChart({ track }: { track: ProgressionTrack }) {
  const { t, i18n } = useTranslation();
  const data = useMemo(
    () => track.entries.map((e) => ({ recordedOn: e.recordedOn, level: e.level })),
    [track.entries],
  );
  return (
    <figure aria-label={t("progression.chartLabel", { name: track.name })} className="h-[160px]">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 12, bottom: 0, left: 0 }}>
          <CartesianGrid stroke="var(--bn-border-subtle)" vertical={false} />
          <XAxis
            dataKey="recordedOn"
            tickFormatter={(v: string) => formatCalendarDate(v, i18n.language) ?? v}
            tick={{ fill: "var(--bn-fg-muted)", fontSize: 11.5 }}
            tickLine={false}
            axisLine={{ stroke: "var(--bn-border)" }}
            minTickGap={32}
          />
          <YAxis
            domain={[0, Math.max(track.targetLevel ?? 0, ...data.map((d) => d.level), 10)]}
            allowDecimals={false}
            tick={{ fill: "var(--bn-fg-muted)", fontSize: 11.5 }}
            tickLine={false}
            axisLine={false}
            width={36}
          />
          {track.targetLevel !== null && (
            <ReferenceLine
              y={track.targetLevel}
              stroke="var(--bn-fg-muted)"
              strokeDasharray="4 4"
              ifOverflow="extendDomain"
            />
          )}
          <Tooltip
            content={LevelTooltip}
            cursor={{ stroke: "var(--bn-fg-muted)", strokeDasharray: "3 3" }}
          />
          <Line
            type="stepAfter"
            dataKey="level"
            stroke="var(--bn-primary)"
            strokeWidth={2}
            dot={{ r: 4, fill: "var(--bn-primary)", strokeWidth: 2, stroke: "var(--bn-surface)" }}
            activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--bn-surface)" }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </figure>
  );
}

function History({ track }: { track: ProgressionTrack }) {
  const { t, i18n } = useTranslation();
  const remove = useDeleteEntry();
  const errorMessage = useErrorMessage();
  return (
    <div className="mt-4 border-t border-line-subtle pt-4">
      {track.entries.length >= 2 && <LevelChart track={track} />}
      <ul className="mt-2 flex flex-col">
        {[...track.entries].reverse().map((e) => (
          <li key={e.id} className="flex items-center gap-3 py-1.5">
            <span className="w-28 text-[13px] text-fg-secondary">
              {formatCalendarDate(e.recordedOn, i18n.language)}
            </span>
            <span className="tabular w-20 text-[13px] text-fg">
              {t("progression.level", { level: e.level })}
            </span>
            <span className="min-w-0 flex-1 truncate text-[12.5px] text-fg-muted">{e.note}</span>
            <Button
              variant="ghost"
              size="icon"
              aria-label={`${t("progression.deleteEntry")} — ${formatCalendarDate(e.recordedOn, i18n.language) ?? ""}`}
              disabled={remove.isPending}
              onClick={() =>
                remove.mutate(e.id, {
                  onSuccess: () => toast.success(t("progression.toast.entryDeleted")),
                  onError: (err) => toast.error(errorMessage(err)),
                })
              }
            >
              <X />
            </Button>
          </li>
        ))}
      </ul>
    </div>
  );
}

function TrackCard({
  track,
  onEdit,
  onDelete,
  onAddEntry,
}: {
  track: ProgressionTrack;
  onEdit: () => void;
  onDelete: () => void;
  onAddEntry: () => void;
}) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const level = currentLevel(track);
  const last = track.entries.at(-1);
  const target = track.targetLevel;
  const reached = level !== null && target !== null && level >= target;

  return (
    <Panel className="px-5 py-4">
      <div className="flex flex-wrap items-start gap-x-6 gap-y-3">
        <div className="min-w-0 flex-1">
          <div className="flex flex-wrap items-center gap-2">
            <h2 className="text-[15px] font-medium text-fg">{track.name}</h2>
            <Badge>{t(`progression.kinds.${track.kind}`)}</Badge>
            {reached && <Badge tone="success">{t("progression.reached")}</Badge>}
          </div>
          <p className="mt-1 text-[12.5px] text-fg-muted">
            {last
              ? t("progression.lastEntry", {
                  date: formatCalendarDate(last.recordedOn, i18n.language) ?? "",
                })
              : t("progression.noLevel")}
          </p>
        </div>
        <div className="text-right">
          <p className="tabular font-display text-[26px] leading-none text-fg">
            {level ?? <span className="text-[15px] text-fg-muted">{t("common.notProvided")}</span>}
          </p>
          <p className="mt-1 text-[12.5px] text-fg-secondary">
            {target === null
              ? t("progression.noTarget")
              : t("progression.target", { level: target })}
          </p>
        </div>
        <div className="flex items-center gap-1">
          <Button size="sm" onClick={onAddEntry}>
            <Plus aria-hidden />
            {t("progression.addEntry")}
          </Button>
          <MenuRoot>
            <MenuTrigger asChild>
              <Button
                variant="ghost"
                size="icon"
                aria-label={`${t("common.moreActions")} — ${track.name}`}
              >
                <MoreHorizontal />
              </Button>
            </MenuTrigger>
            <MenuContent>
              <MenuItem icon={<Pencil />} onSelect={onEdit}>
                {t("common.edit")}
              </MenuItem>
              <MenuItem icon={<Trash2 />} tone="danger" onSelect={onDelete}>
                {t("common.delete")}
              </MenuItem>
            </MenuContent>
          </MenuRoot>
        </div>
      </div>
      {target !== null && level !== null && (
        <div className="mt-3 flex items-center gap-3">
          <Progress
            value={level / target}
            label={t("progression.target", { level: target })}
            tone={reached ? "success" : "primary"}
          />
          {!reached && (
            <span className="shrink-0 text-[12px] text-fg-muted">
              {t("progression.remaining", { count: target - level })}
            </span>
          )}
        </div>
      )}
      {track.notes && (
        <p className="mt-3 max-w-[68ch] text-[13px] whitespace-pre-line text-fg-secondary">
          {track.notes}
        </p>
      )}
      {track.entries.length > 0 && (
        <Button
          variant="ghost"
          size="sm"
          className="mt-2 -ml-2.5"
          aria-expanded={open}
          onClick={() => setOpen((o) => !o)}
        >
          {t(open ? "progression.hideHistory" : "progression.showHistory")}
        </Button>
      )}
      {open && <History track={track} />}
    </Panel>
  );
}

export function ProgressionPage() {
  const { t } = useTranslation();
  const { profile, isLoading: profileLoading, error: profileError } = useActiveProfile();
  const tracks = useProgression(profile?.id ?? null);
  const remove = useDeleteTrack();
  const openProfileDialog = useUiStore((s) => s.openProfileDialog);
  const errorMessage = useErrorMessage();
  const [dialog, setDialog] = useState<TrackDialog>(null);
  const [entryFor, setEntryFor] = useState<ProgressionTrack | null>(null);
  const [toDelete, setToDelete] = useState<ProgressionTrack | null>(null);

  if (profileLoading) {
    return (
      <Page>
        <LoadingState />
      </Page>
    );
  }
  if (profileError) {
    return (
      <Page>
        <ErrorState error={profileError} />
      </Page>
    );
  }
  if (!profile) {
    return (
      <Page>
        <PageHeader title={t("progression.title")} />
        <EmptyState
          icon={<UserRound />}
          title={t("progression.noProfileTitle")}
          body={t("progression.noProfileBody")}
          action={
            <Button variant="primary" onClick={() => openProfileDialog({ mode: "create" })}>
              <Plus />
              {t("profiles.create")}
            </Button>
          }
        />
      </Page>
    );
  }

  const list = tracks.data ?? [];
  const editing = dialog?.mode === "edit" ? dialog.track : null;
  const createButton = (
    <Button variant="primary" onClick={() => setDialog({ mode: "create" })}>
      <Plus />
      {t("progression.create")}
    </Button>
  );

  return (
    <Page>
      <PageHeader
        title={t("progression.title")}
        subtitle={t("progression.subtitle", { name: profile.characterName })}
        actions={createButton}
      />
      {tracks.isLoading ? (
        <LoadingState />
      ) : tracks.error ? (
        <ErrorState error={tracks.error} onRetry={() => void tracks.refetch()} />
      ) : list.length === 0 ? (
        <EmptyState
          icon={<TrendingUp />}
          title={t("progression.emptyTitle")}
          body={t("progression.emptyBody")}
          action={createButton}
        />
      ) : (
        <div className="flex flex-col gap-3">
          {list.map((track) => (
            <TrackCard
              key={track.id}
              track={track}
              onEdit={() => setDialog({ mode: "edit", track })}
              onDelete={() => setToDelete(track)}
              onAddEntry={() => setEntryFor(track)}
            />
          ))}
        </div>
      )}

      <Dialog
        open={dialog !== null}
        onOpenChange={(o) => !o && setDialog(null)}
        title={t(editing ? "progression.editTitle" : "progression.createTitle")}
      >
        {dialog && (
          <TrackForm
            key={editing?.id ?? "new"}
            track={editing}
            profileId={profile.id}
            onDone={() => setDialog(null)}
          />
        )}
      </Dialog>
      <Dialog
        open={entryFor !== null}
        onOpenChange={(o) => !o && setEntryFor(null)}
        title={t("progression.entryTitle")}
      >
        {entryFor && (
          <EntryForm key={entryFor.id} track={entryFor} onDone={() => setEntryFor(null)} />
        )}
      </Dialog>
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={t("progression.deleteTitle")}
        body={t("progression.deleteBody", { name: toDelete?.name ?? "" })}
        confirmLabel={t("common.delete")}
        pending={remove.isPending}
        onConfirm={() => {
          if (!toDelete) return;
          remove.mutate(toDelete.id, {
            onSuccess: () => toast.success(t("progression.toast.deleted")),
            onError: (e) => toast.error(errorMessage(e)),
            onSettled: () => setToDelete(null),
          });
        }}
      />
    </Page>
  );
}
