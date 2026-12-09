import { useMemo, useState, type FormEvent } from "react";
import { Coins, MoreHorizontal, Pencil, Plus, Trash2, UserRound } from "lucide-react";
import {
  CartesianGrid,
  Line,
  LineChart,
  ResponsiveContainer,
  Tooltip,
  XAxis,
  YAxis,
  type TooltipContentProps,
  type TooltipValueType,
} from "recharts";
import { useTranslation } from "react-i18next";
import type { NetWorthEntry } from "@/core/contracts";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog, Dialog } from "@/components/ui/Dialog";
import { Field, Input, Textarea } from "@/components/ui/Field";
import { MenuContent, MenuItem, MenuRoot, MenuTrigger } from "@/components/ui/Menu";
import { Panel, PanelHeader } from "@/components/ui/Panel";
import { EmptyState, ErrorState, LoadingState } from "@/components/feedback/States";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { toast } from "@/core/stores/toast";
import { useUiStore } from "@/core/stores/ui";
import { cn } from "@/core/utils/cn";
import { formatCalendarDate, formatNumber } from "@/core/utils/format";
import { useActiveProfile } from "@/modules/profile/api";
import { Badge } from "@/components/ui/Badge";
import { useCreateNetWorth, useDeleteNetWorth, useNetWorth, useUpdateNetWorth } from "./api";
import { GameDataPanel } from "./GameDataPanel";
import {
  entryTotal,
  initialValues,
  validateNetWorth,
  type NetWorthFieldError,
  type NetWorthFormErrors,
  type NetWorthFormValues,
} from "./validation";

type DialogState = { mode: "create" } | { mode: "edit"; entry: NetWorthEntry } | null;

function EntryForm({
  entry,
  profileId,
  onDone,
}: {
  entry: NetWorthEntry | null;
  profileId: string;
  onDone: () => void;
}) {
  const { t } = useTranslation();
  const [values, setValues] = useState(() => initialValues(entry));
  const [errors, setErrors] = useState<NetWorthFormErrors>({});
  const create = useCreateNetWorth();
  const update = useUpdateNetWorth();
  const errorMessage = useErrorMessage();
  const pending = create.isPending || update.isPending;

  const set = (key: keyof NetWorthFormValues, value: string) =>
    setValues((v) => ({ ...v, [key]: value }));
  const message = (e: NetWorthFieldError | undefined) => {
    if (!e) return undefined;
    return e.key === "tooLong" ? t("validation.tooLong", { max: e.max }) : t(`validation.${e.key}`);
  };

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    const { errors: found, input } = validateNetWorth(values);
    setErrors(found);
    if (!input) return;
    const callbacks = {
      onSuccess: () => {
        toast.success(t(entry ? "netWorth.toast.updated" : "netWorth.toast.created"));
        onDone();
      },
      onError: (e: unknown) => toast.error(errorMessage(e)),
    };
    if (entry) update.mutate({ id: entry.id, input }, callbacks);
    else create.mutate({ profileId, input }, callbacks);
  };

  return (
    <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
      <div className="grid grid-cols-2 gap-3">
        <Field label={t("netWorth.fields.recordedOn")} error={message(errors.recordedOn)}>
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
        <Field label={t("netWorth.fields.liquidSilver")} error={message(errors.liquidSilver)}>
          {(p) => (
            <Input
              {...p}
              autoFocus
              inputMode="numeric"
              autoComplete="off"
              className="tabular"
              value={values.liquidSilver}
              onChange={(e) => set("liquidSilver", e.target.value)}
            />
          )}
        </Field>
      </div>
      <Field
        label={t("netWorth.fields.assetsEstimate")}
        optional
        hint={t("netWorth.assetsHint")}
        error={message(errors.assetsEstimate)}
      >
        {(p) => (
          <Input
            {...p}
            inputMode="numeric"
            autoComplete="off"
            className="tabular"
            value={values.assetsEstimate}
            onChange={(e) => set("assetsEstimate", e.target.value)}
          />
        )}
      </Field>
      <Field label={t("netWorth.fields.note")} optional error={message(errors.note)}>
        {(p) => (
          <Textarea {...p} value={values.note} onChange={(e) => set("note", e.target.value)} />
        )}
      </Field>
      <div className="mt-1 flex justify-end gap-2">
        <Button variant="ghost" onClick={onDone}>
          {t("common.cancel")}
        </Button>
        <Button type="submit" variant="primary" disabled={pending}>
          {pending ? t("common.saving") : entry ? t("common.save") : t("common.create")}
        </Button>
      </div>
    </form>
  );
}

function TotalTooltip({ active, payload }: TooltipContentProps<TooltipValueType, string | number>) {
  const { i18n } = useTranslation();
  const row = payload?.[0]?.payload as { recordedOn: string; total: number } | undefined;
  if (!active || !row) return null;
  return (
    <div className="rounded-control border border-line bg-surface-raised px-3 py-2 shadow-lg">
      <p className="text-[12px] text-fg-muted">
        {formatCalendarDate(row.recordedOn, i18n.language)}
      </p>
      <p className="tabular text-sm text-fg">{formatNumber(row.total, i18n.language)}</p>
    </div>
  );
}

function TotalChart({ entries }: { entries: NetWorthEntry[] }) {
  const { t, i18n } = useTranslation();
  const data = useMemo(
    () => entries.map((e) => ({ recordedOn: e.recordedOn, total: entryTotal(e) })),
    [entries],
  );
  const compact = new Intl.NumberFormat(i18n.language, { notation: "compact" });
  return (
    <figure aria-label={t("netWorth.chartLabel")} className="h-[220px] px-2">
      <ResponsiveContainer width="100%" height="100%">
        <LineChart data={data} margin={{ top: 8, right: 16, bottom: 0, left: 8 }}>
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
            tickFormatter={(v: number) => compact.format(v)}
            tick={{ fill: "var(--bn-fg-muted)", fontSize: 11.5 }}
            tickLine={false}
            axisLine={false}
            width={52}
          />
          <Tooltip
            content={TotalTooltip}
            cursor={{ stroke: "var(--bn-fg-muted)", strokeDasharray: "3 3" }}
          />
          <Line
            type="monotone"
            dataKey="total"
            stroke="var(--bn-secondary)"
            strokeWidth={2}
            dot={{ r: 4, fill: "var(--bn-secondary)", strokeWidth: 2, stroke: "var(--bn-surface)" }}
            activeDot={{ r: 5, strokeWidth: 2, stroke: "var(--bn-surface)" }}
            isAnimationActive={false}
          />
        </LineChart>
      </ResponsiveContainer>
    </figure>
  );
}

function Summary({ entries }: { entries: NetWorthEntry[] }) {
  const { t, i18n } = useTranslation();
  const latest = entries.at(-1);
  if (!latest) return null;
  const previous = entries.at(-2);
  const total = entryTotal(latest);
  const before = previous ? entryTotal(previous) : null;
  const delta = before === null ? null : total - before;
  const deltaRatio = before !== null && delta !== null && before > 0 ? delta / before : null;
  return (
    <div className="flex flex-wrap items-end gap-x-12 gap-y-4 px-6 py-5">
      <div>
        <p className="text-[12.5px] text-fg-muted">
          {t("netWorth.latest", {
            date: formatCalendarDate(latest.recordedOn, i18n.language) ?? "",
          })}
        </p>
        <p className="tabular font-display text-[34px] leading-tight text-fg">
          {formatNumber(total, i18n.language)}
        </p>
        {latest.assetsEstimate === null && (
          <p className="text-[12px] text-fg-muted">{t("netWorth.assetsUnknown")}</p>
        )}
      </div>
      <div>
        <p className="text-[12.5px] text-fg-muted">{t("netWorth.change")}</p>
        {delta === null ? (
          <p className="text-sm text-fg-secondary">{t("netWorth.firstEntry")}</p>
        ) : (
          <p
            className={cn(
              "tabular text-lg",
              delta > 0 ? "text-success" : delta < 0 ? "text-danger" : "text-fg",
            )}
          >
            {delta > 0 ? "+" : delta < 0 ? "−" : ""}
            {formatNumber(Math.abs(delta), i18n.language)}
            {deltaRatio !== null && (
              <span className="ml-2 text-[13px] text-fg-muted">
                {new Intl.NumberFormat(i18n.language, {
                  style: "percent",
                  maximumFractionDigits: 1,
                  signDisplay: "exceptZero",
                }).format(deltaRatio)}
              </span>
            )}
          </p>
        )}
      </div>
    </div>
  );
}

export function NetWorthPage() {
  const { t, i18n } = useTranslation();
  const { profile, isLoading: profileLoading, error: profileError } = useActiveProfile();
  const entries = useNetWorth(profile?.id ?? null);
  const remove = useDeleteNetWorth();
  const openProfileDialog = useUiStore((s) => s.openProfileDialog);
  const errorMessage = useErrorMessage();
  const [dialog, setDialog] = useState<DialogState>(null);
  const [toDelete, setToDelete] = useState<NetWorthEntry | null>(null);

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
        <PageHeader title={t("netWorth.title")} />
        <EmptyState
          icon={<UserRound />}
          title={t("netWorth.noProfileTitle")}
          body={t("netWorth.noProfileBody")}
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

  const list = entries.data ?? [];
  const newestFirst = [...list].reverse();
  const editing = dialog?.mode === "edit" ? dialog.entry : null;

  return (
    <Page>
      <PageHeader
        title={t("netWorth.title")}
        subtitle={t("netWorth.subtitle", { name: profile.characterName })}
        actions={
          <Button variant="primary" onClick={() => setDialog({ mode: "create" })}>
            <Plus />
            {t("netWorth.create")}
          </Button>
        }
      />
      <GameDataPanel profileId={profile.id} />
      {entries.isLoading ? (
        <LoadingState />
      ) : entries.error ? (
        <ErrorState error={entries.error} onRetry={() => void entries.refetch()} />
      ) : list.length === 0 ? (
        <EmptyState
          icon={<Coins />}
          title={t("netWorth.emptyTitle")}
          body={t("netWorth.emptyBody")}
          action={
            <Button variant="primary" onClick={() => setDialog({ mode: "create" })}>
              <Plus />
              {t("netWorth.create")}
            </Button>
          }
        />
      ) : (
        <div className="flex flex-col gap-6">
          <Panel>
            <Summary entries={list} />
            {list.length >= 2 && (
              <div className="border-t border-line-subtle pt-2 pb-4">
                <PanelHeader title={t("netWorth.chartTitle")} />
                <TotalChart entries={list} />
              </div>
            )}
          </Panel>
          <Panel className="pb-2">
            <PanelHeader title={t("netWorth.entriesTitle")} />
            <table className="w-full border-collapse">
              <thead>
                <tr className="text-left text-[12px] text-fg-muted">
                  <th scope="col" className="px-5 pb-2 font-medium">
                    {t("netWorth.fields.recordedOn")}
                  </th>
                  <th scope="col" className="px-5 pb-2 text-right font-medium">
                    {t("netWorth.fields.liquidSilver")}
                  </th>
                  <th scope="col" className="px-5 pb-2 text-right font-medium">
                    {t("netWorth.fields.assetsEstimate")}
                  </th>
                  <th scope="col" className="px-5 pb-2 text-right font-medium">
                    {t("netWorth.total")}
                  </th>
                  <th scope="col" className="w-12 px-3 pb-2">
                    <span className="sr-only">{t("common.moreActions")}</span>
                  </th>
                </tr>
              </thead>
              <tbody>
                {newestFirst.map((entry) => (
                  <tr key={entry.id} className="border-t border-line-subtle align-top">
                    <th scope="row" className="px-5 py-2.5 text-left font-normal">
                      <span className="text-sm text-fg">
                        {formatCalendarDate(entry.recordedOn, i18n.language)}
                      </span>
                      {entry.source === "capture" && (
                        <Badge tone="info" className="ml-2">
                          {t("netWorth.automatic")}
                        </Badge>
                      )}
                      {entry.note && (
                        <p className="mt-0.5 max-w-[40ch] text-[12.5px] text-fg-muted">
                          {entry.note}
                        </p>
                      )}
                    </th>
                    <td className="tabular px-5 py-2.5 text-right text-sm text-fg">
                      {formatNumber(entry.liquidSilver, i18n.language)}
                    </td>
                    <td className="tabular px-5 py-2.5 text-right text-sm">
                      {entry.assetsEstimate === null ? (
                        <span className="text-[13px] text-fg-muted">{t("common.notProvided")}</span>
                      ) : (
                        <span className="text-fg">
                          {formatNumber(entry.assetsEstimate, i18n.language)}
                        </span>
                      )}
                    </td>
                    <td className="tabular px-5 py-2.5 text-right text-sm font-medium text-fg">
                      {formatNumber(entryTotal(entry), i18n.language)}
                    </td>
                    <td className="px-3 py-1.5 text-right">
                      <MenuRoot>
                        <MenuTrigger asChild>
                          <Button variant="ghost" size="icon" aria-label={t("common.moreActions")}>
                            <MoreHorizontal />
                          </Button>
                        </MenuTrigger>
                        <MenuContent>
                          <MenuItem
                            icon={<Pencil />}
                            onSelect={() => setDialog({ mode: "edit", entry })}
                          >
                            {t("common.edit")}
                          </MenuItem>
                          <MenuItem
                            icon={<Trash2 />}
                            tone="danger"
                            onSelect={() => setToDelete(entry)}
                          >
                            {t("common.delete")}
                          </MenuItem>
                        </MenuContent>
                      </MenuRoot>
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </Panel>
        </div>
      )}

      <Dialog
        open={dialog !== null}
        onOpenChange={(o) => !o && setDialog(null)}
        title={t(editing ? "netWorth.editTitle" : "netWorth.createTitle")}
      >
        {dialog && (
          <EntryForm
            key={editing?.id ?? "new"}
            entry={editing}
            profileId={profile.id}
            onDone={() => setDialog(null)}
          />
        )}
      </Dialog>
      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={t("netWorth.deleteTitle")}
        body={t("netWorth.deleteBody", {
          date: toDelete ? (formatCalendarDate(toDelete.recordedOn, i18n.language) ?? "") : "",
        })}
        confirmLabel={t("common.delete")}
        pending={remove.isPending}
        onConfirm={() => {
          if (!toDelete) return;
          remove.mutate(toDelete.id, {
            onSuccess: () => toast.success(t("netWorth.toast.deleted")),
            onError: (e) => toast.error(errorMessage(e)),
            onSettled: () => setToDelete(null),
          });
        }}
      />
    </Page>
  );
}
