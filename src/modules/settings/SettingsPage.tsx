import { useState, type FormEvent, type ReactNode } from "react";
import { Copy, Download, Monitor, Moon, Sun, Upload } from "lucide-react";
import { useQuery, useQueryClient } from "@tanstack/react-query";
import { open as openFileDialog, save as saveFileDialog } from "@tauri-apps/plugin-dialog";
import { useTranslation } from "react-i18next";
import {
  LANGUAGES,
  REGIONS,
  type AutoBackup,
  type Language,
  type MarketFees,
  type Region,
} from "@/core/contracts";
import { queryKeys } from "@/core/query/client";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { Field, Input, Select } from "@/components/ui/Field";
import { Panel } from "@/components/ui/Panel";
import { SegmentedControl } from "@/components/ui/SegmentedControl";
import { Switch } from "@/components/ui/Switch";
import { ErrorState, LoadingState } from "@/components/feedback/States";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { applyLanguage } from "@/core/i18n";
import { THEME_PREFERENCES, useAppearance, type ThemePreference } from "@/core/stores/appearance";
import { toast } from "@/core/stores/toast";
import { formatCalendarDate, formatDateTime, formatNumber } from "@/core/utils/format";
import { useDataSources } from "@/modules/dashboard/api";
import { useCatalogStatus } from "@/modules/market/api";
import { formatAge } from "@/modules/market/freshness";
import { useProfiles } from "@/modules/profile/api";
import {
  settingsApi,
  useSetActiveProfile,
  useSettings,
  useSystemInfo,
  useCaptureStatus,
  useClearIconCache,
  useIconCacheStats,
  useUpdateSettings,
} from "./api";
import { DEFAULT_MARKET_FEES, parsePercent, percentText } from "./fees";

const LANGUAGE_NAMES: Record<Language, string> = { "fr-FR": "Français", "en-GB": "English (UK)" };

function Section({
  title,
  description,
  children,
}: {
  title: string;
  description?: string;
  children: ReactNode;
}) {
  return (
    <section className="grid grid-cols-1 gap-x-10 gap-y-4 border-t border-line-subtle py-8 first:border-t-0 first:pt-0 lg:grid-cols-[240px_1fr]">
      <div>
        <h2 className="text-[15px] font-semibold text-fg">{title}</h2>
        {description && <p className="mt-1 text-[13px] text-fg-muted">{description}</p>}
      </div>
      <div className="min-w-0">{children}</div>
    </section>
  );
}

function SettingRow({
  label,
  hint,
  htmlFor,
  children,
}: {
  label: string;
  hint?: string;
  htmlFor?: string;
  children: ReactNode;
}) {
  return (
    <div className="flex flex-wrap items-center justify-between gap-x-8 gap-y-2 border-b border-line-subtle py-4 first:pt-0 last:border-b-0 last:pb-0">
      <div className="min-w-0 flex-1 basis-64">
        <label htmlFor={htmlFor} className="text-sm text-fg">
          {label}
        </label>
        {hint && <p className="mt-0.5 text-[13px] text-fg-muted">{hint}</p>}
      </div>
      <div className="w-64 shrink-0">{children}</div>
    </div>
  );
}

function DiagnosticRow({
  label,
  value,
  copyable,
  action,
}: {
  label: string;
  value: string;
  copyable?: boolean;
  action?: ReactNode;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-4 border-b border-line-subtle py-3 last:border-b-0">
      <dt className="w-40 shrink-0 text-[13px] text-fg-muted">{label}</dt>
      <dd className="min-w-0 flex-1 truncate text-[13px] text-fg" title={value} data-selectable>
        {value}
      </dd>
      {action}
      {copyable && (
        <Button
          variant="ghost"
          size="icon"
          aria-label={`${t("settings.copy")} : ${label}`}
          onClick={() =>
            void navigator.clipboard.writeText(value).then(() => toast.info(t("settings.copied")))
          }
        >
          <Copy />
        </Button>
      )}
    </div>
  );
}

function AppearanceSection() {
  const { t } = useTranslation();
  const theme = useAppearance((s) => s.theme);
  const setTheme = useAppearance((s) => s.setTheme);
  const bubble = useAppearance((s) => s.assistantBubble);
  const setBubble = useAppearance((s) => s.setAssistantBubble);
  const icons: Record<ThemePreference, ReactNode> = {
    system: <Monitor aria-hidden />,
    light: <Sun aria-hidden />,
    dark: <Moon aria-hidden />,
  };
  return (
    <Section title={t("settings.appearance.title")} description={t("settings.appearance.body")}>
      <Panel className="px-5 py-4">
        <SettingRow
          label={t("settings.appearance.theme")}
          hint={t("settings.appearance.themeHint")}
        >
          <SegmentedControl
            label={t("settings.appearance.theme")}
            value={theme}
            onChange={setTheme}
            options={THEME_PREFERENCES.map((value) => ({
              value,
              label: t(`settings.appearance.themes.${value}`),
              icon: icons[value],
            }))}
          />
        </SettingRow>
        <SettingRow
          label={t("settings.appearance.bubble")}
          hint={t("settings.appearance.bubbleHint")}
          htmlFor="assistant-bubble"
        >
          <div className="flex justify-end">
            <Switch id="assistant-bubble" checked={bubble} onCheckedChange={setBubble} />
          </div>
        </SettingRow>
      </Panel>
    </Section>
  );
}

function BackupSection() {
  const { t } = useTranslation();
  const client = useQueryClient();
  const errorMessage = useErrorMessage();
  const [confirmImport, setConfirmImport] = useState(false);
  const [busy, setBusy] = useState(false);

  const filters = [{ name: t("settings.backupFilterName"), extensions: ["json"] }];

  const exportBackup = async () => {
    const date = new Date().toISOString().slice(0, 10);
    const path = await saveFileDialog({
      defaultPath: `${t("settings.backupFileName")}-${date}.json`,
      filters,
    });
    if (!path) return;
    setBusy(true);
    try {
      const summary = await settingsApi.exportBackup(path);
      toast.success(t("settings.exportDone", { count: summary.profiles }));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  const importBackup = async () => {
    setConfirmImport(false);
    const path = await openFileDialog({ multiple: false, directory: false, filters });
    if (typeof path !== "string") return;
    setBusy(true);
    try {
      const summary = await settingsApi.importBackup(path);
      await client.invalidateQueries();
      toast.success(t("settings.importDone", { count: summary.profiles }));
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <Section title={t("settings.data")} description={t("settings.dataBody")}>
      <div id="backup" className="flex flex-wrap gap-2">
        <Button disabled={busy} onClick={() => void exportBackup()}>
          <Download />
          {t("settings.export")}
        </Button>
        <Button disabled={busy} onClick={() => setConfirmImport(true)}>
          <Upload />
          {t("settings.import")}
        </Button>
      </div>
      <ConfirmDialog
        open={confirmImport}
        onOpenChange={setConfirmImport}
        title={t("settings.importConfirmTitle")}
        body={t("settings.importConfirmBody")}
        confirmLabel={t("settings.importConfirmAction")}
        onConfirm={() => void importBackup()}
      />
      <AutoBackups />
    </Section>
  );
}

/** Daily backups written by Basile, restorable in one click (a safety copy is made first). */
function AutoBackups() {
  const { t, i18n } = useTranslation();
  const client = useQueryClient();
  const errorMessage = useErrorMessage();
  const backups = useQuery({ queryKey: queryKeys.autoBackups, queryFn: settingsApi.autoBackups });
  const [restoring, setRestoring] = useState<AutoBackup | null>(null);
  const [busy, setBusy] = useState(false);
  const label = (b: AutoBackup) =>
    b.beforeRestore
      ? t("settings.autoBackups.beforeRestore", { at: b.label })
      : (formatCalendarDate(b.label, i18n.language) ?? b.label);

  const restore = async (b: AutoBackup) => {
    setBusy(true);
    try {
      const summary = await settingsApi.restoreAutoBackup(b.fileName);
      await client.invalidateQueries();
      toast.success(t("settings.importDone", { count: summary.profiles }));
      setRestoring(null);
    } catch (e) {
      toast.error(errorMessage(e));
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="mt-6">
      <h3 className="text-sm text-fg">{t("settings.autoBackups.title")}</h3>
      <p className="mt-0.5 max-w-[68ch] text-[13px] text-fg-muted">
        {t("settings.autoBackups.body")}
      </p>
      {(backups.data ?? []).length === 0 ? (
        <p className="mt-2 text-[13px] text-fg-muted">{t("settings.autoBackups.none")}</p>
      ) : (
        <ul aria-label={t("settings.autoBackups.title")} className="mt-2 max-w-xl">
          {backups.data?.map((b) => (
            <li
              key={b.fileName}
              className="flex items-center gap-3 border-t border-line-subtle py-2 first:border-t-0"
            >
              <span className="flex-1 text-[13px] text-fg">{label(b)}</span>
              <span className="tabular text-[12px] text-fg-muted">
                {t("settings.autoBackups.size", {
                  size:
                    formatNumber(Math.max(1, Math.round(b.sizeBytes / 1024)), i18n.language) ?? "",
                })}
              </span>
              <Button size="sm" variant="ghost" disabled={busy} onClick={() => setRestoring(b)}>
                {t("settings.autoBackups.restore")}
              </Button>
            </li>
          ))}
        </ul>
      )}
      <ConfirmDialog
        open={restoring !== null}
        onOpenChange={(open) => !open && setRestoring(null)}
        title={t("settings.autoBackups.confirmTitle", {
          label: restoring ? label(restoring) : "",
        })}
        body={t("settings.autoBackups.confirmBody")}
        confirmLabel={t("settings.autoBackups.restore")}
        pending={busy}
        onConfirm={() => restoring && void restore(restoring)}
      />
    </div>
  );
}

function MarketFeesSection({ fees }: { fees: MarketFees }) {
  const { t, i18n } = useTranslation();
  const update = useUpdateSettings();
  const errorMessage = useErrorMessage();
  const toText = (f: MarketFees) => ({
    salesTaxPremiumPct: percentText(f.salesTaxPremiumPct, i18n.language),
    salesTaxStandardPct: percentText(f.salesTaxStandardPct, i18n.language),
    setupFeePct: percentText(f.setupFeePct, i18n.language),
  });
  const [premium, setPremium] = useState(fees.premium);
  const [values, setValues] = useState(() => toText(fees));
  const [submitted, setSubmitted] = useState(false);

  const parsed = {
    salesTaxPremiumPct: parsePercent(values.salesTaxPremiumPct),
    salesTaxStandardPct: parsePercent(values.salesTaxStandardPct),
    setupFeePct: parsePercent(values.setupFeePct),
  };
  const fields = [
    ["salesTaxPremiumPct", "settings.salesTaxPremium"],
    ["salesTaxStandardPct", "settings.salesTaxStandard"],
    ["setupFeePct", "settings.setupFee"],
  ] as const;

  const save = (next: MarketFees) =>
    update.mutate(
      { marketFees: next },
      {
        onSuccess: (s) => {
          setValues(toText(s.marketFees));
          setPremium(s.marketFees.premium);
          setSubmitted(false);
          toast.success(t("settings.saved"));
        },
        onError: (e) => toast.error(errorMessage(e)),
      },
    );

  const onSubmit = (event: FormEvent) => {
    event.preventDefault();
    setSubmitted(true);
    const { salesTaxPremiumPct, salesTaxStandardPct, setupFeePct } = parsed;
    if (salesTaxPremiumPct === null || salesTaxStandardPct === null || setupFeePct === null) return;
    save({ premium, salesTaxPremiumPct, salesTaxStandardPct, setupFeePct });
  };

  return (
    <Section title={t("settings.market")} description={t("settings.marketBody")}>
      <form onSubmit={onSubmit} noValidate className="flex flex-col gap-4">
        <label className="flex items-center gap-2.5 text-sm text-fg">
          <input
            type="checkbox"
            className="size-4 accent-(--bn-primary-fill)"
            checked={premium}
            onChange={(e) => setPremium(e.target.checked)}
          />
          {t("settings.premium")}
        </label>
        <p className="-mt-2 text-[13px] text-fg-muted">{t("settings.premiumHint")}</p>
        <div className="grid max-w-xl grid-cols-3 gap-3">
          {fields.map(([key, label]) => (
            <Field
              key={key}
              label={t(label)}
              error={submitted && parsed[key] === null ? t("validation.invalidPercent") : undefined}
            >
              {(p) => (
                <Input
                  {...p}
                  inputMode="decimal"
                  autoComplete="off"
                  className="tabular"
                  value={values[key]}
                  onChange={(e) => setValues((v) => ({ ...v, [key]: e.target.value }))}
                />
              )}
            </Field>
          ))}
        </div>
        <p className="max-w-[68ch] text-[13px] text-fg-muted">{t("settings.feesHint")}</p>
        <div className="flex gap-2">
          <Button type="submit" variant="primary" disabled={update.isPending}>
            {update.isPending ? t("common.saving") : t("common.save")}
          </Button>
          <Button
            variant="ghost"
            onClick={() => save(DEFAULT_MARKET_FEES)}
            disabled={update.isPending}
          >
            {t("settings.resetFees")}
          </Button>
        </div>
      </form>
    </Section>
  );
}

function CaptureSection({ enabled }: { enabled: boolean }) {
  const { t, i18n } = useTranslation();
  const update = useUpdateSettings();
  const status = useCaptureStatus();
  const errorMessage = useErrorMessage();
  const s = status.data;
  const count = (n: number) => formatNumber(n, i18n.language) ?? "0";

  return (
    <Section title={t("settings.capture.title")} description={t("settings.capture.body")}>
      <label className="flex items-center gap-2.5 text-sm text-fg">
        <input
          type="checkbox"
          className="size-4 accent-(--bn-primary-fill)"
          checked={enabled}
          disabled={update.isPending}
          onChange={(e) =>
            update.mutate(
              { captureEnabled: e.target.checked },
              { onError: (err) => toast.error(errorMessage(err)) },
            )
          }
        />
        {t("settings.capture.enable")}
      </label>
      <p className="mt-1 max-w-[68ch] text-[13px] text-fg-muted">{t("settings.capture.hint")}</p>

      {s && !s.available && (
        <div
          role="status"
          className="mt-4 max-w-[68ch] rounded-panel border border-line bg-surface-raised px-4 py-3"
        >
          <p className="text-sm font-medium text-fg">{t("settings.capture.npcapMissing")}</p>
          <p className="mt-1 text-[13px] text-fg-secondary">{t("settings.capture.withoutNpcap")}</p>
          <ol className="mt-2 list-decimal pl-5 text-[13px] text-fg-secondary">
            <li>{t("settings.capture.step1")}</li>
            <li>{t("settings.capture.step2")}</li>
            <li>{t("settings.capture.step3")}</li>
          </ol>
        </div>
      )}

      {s && enabled && (
        <dl className="mt-4 grid max-w-xl grid-cols-2 gap-x-8 gap-y-3 sm:grid-cols-4">
          <div className="col-span-2 sm:col-span-4">
            <dt className="sr-only">{t("settings.capture.state")}</dt>
            <dd className="text-sm text-fg">
              {!s.running
                ? t("settings.capture.stopped")
                : s.mode === "elevated"
                  ? t("settings.capture.runningElevated")
                  : t("settings.capture.running", { count: s.devices.length })}
            </dd>
            {!s.running && s.errorCode && (
              <p className="mt-1 max-w-[68ch] text-[13px] text-warning">
                {t(
                  s.errorCode === "declined"
                    ? "settings.capture.declined"
                    : "settings.capture.failed",
                )}
              </p>
            )}
            {!s.running && s.error && (
              <p className="mt-0.5 text-[12px] text-fg-muted" data-selectable>
                {s.error}
              </p>
            )}
          </div>
          {(
            [
              ["packets", s.packets],
              ["messages", s.messages],
              ["encrypted", s.encrypted],
            ] as const
          ).map(([key, value]) => (
            <div key={key}>
              <dt className="text-[12px] text-fg-muted">{t(`settings.capture.${key}`)}</dt>
              <dd className="tabular text-sm text-fg">{count(value)}</dd>
            </div>
          ))}
          <div>
            <dt className="text-[12px] text-fg-muted">{t("settings.capture.lastPacket")}</dt>
            <dd className="text-sm text-fg">
              {s.lastPacketAt ? (
                formatAge(s.lastPacketAt, i18n.language)
              ) : (
                <span className="text-fg-muted">{t("settings.capture.noTraffic")}</span>
              )}
            </dd>
          </div>
          {s.topEvents.length > 0 && (
            <div className="col-span-2 sm:col-span-4">
              <dt className="text-[12px] text-fg-muted">{t("settings.capture.topEvents")}</dt>
              <dd className="tabular mt-1 text-[12.5px] text-fg-secondary" data-selectable>
                {s.topEvents.map((c) => `${c.code}×${c.count}`).join("  ")}
              </dd>
            </div>
          )}
        </dl>
      )}
    </Section>
  );
}

function fileSize(bytes: number, locale: string): string {
  const mb = bytes >= 1_000_000;
  return new Intl.NumberFormat(locale, {
    style: "unit",
    unit: mb ? "megabyte" : "kilobyte",
    maximumFractionDigits: mb ? 1 : 0,
  }).format(mb ? bytes / 1_000_000 : bytes / 1000);
}

function IconCacheRow() {
  const { t, i18n } = useTranslation();
  const stats = useIconCacheStats();
  const clear = useClearIconCache();
  const errorMessage = useErrorMessage();
  const files = stats.data?.files ?? 0;
  return (
    <DiagnosticRow
      label={t("settings.icons")}
      value={
        !stats.data
          ? t("common.noData")
          : files > 0
            ? t("settings.iconsValue", {
                count: files,
                size: fileSize(stats.data.bytes, i18n.language),
              })
            : t("settings.iconsEmpty")
      }
      action={
        <Button
          size="sm"
          variant="ghost"
          disabled={files === 0 || clear.isPending}
          onClick={() =>
            clear.mutate(undefined, {
              onSuccess: () => toast.success(t("settings.iconsCleared")),
              onError: (e) => toast.error(errorMessage(e)),
            })
          }
        >
          {t("settings.clearIcons")}
        </Button>
      }
    />
  );
}

export function SettingsPage() {
  const { t, i18n } = useTranslation();
  const settings = useSettings();
  const profiles = useProfiles();
  const system = useSystemInfo();
  const sources = useDataSources();
  const catalog = useCatalogStatus();
  const update = useUpdateSettings();
  const setActive = useSetActiveProfile();
  const errorMessage = useErrorMessage();

  if (settings.isLoading) {
    return (
      <Page>
        <LoadingState />
      </Page>
    );
  }
  if (settings.error || !settings.data) {
    return (
      <Page>
        <ErrorState error={settings.error} onRetry={() => void settings.refetch()} />
      </Page>
    );
  }

  const current = settings.data;
  const language = (current.language ?? i18n.language) as Language;
  const onError = (e: unknown) => toast.error(errorMessage(e));

  return (
    <Page>
      <PageHeader title={t("settings.title")} subtitle={t("settings.subtitle")} />

      <Section title={t("settings.general")}>
        <SettingRow
          label={t("settings.language")}
          hint={t("settings.languageHint")}
          htmlFor="setting-language"
        >
          <Select
            id="setting-language"
            value={language}
            onChange={(e) => {
              const next = e.target.value as Language;
              update.mutate(
                { language: next },
                {
                  onSuccess: () =>
                    void applyLanguage(next).then(() =>
                      toast.success(t("settings.saved", { lng: next })),
                    ),
                  onError,
                },
              );
            }}
          >
            {LANGUAGES.map((l) => (
              <option key={l} value={l}>
                {LANGUAGE_NAMES[l]}
              </option>
            ))}
          </Select>
        </SettingRow>
        <SettingRow
          label={t("settings.defaultRegion")}
          hint={t("settings.defaultRegionHint")}
          htmlFor="setting-region"
        >
          <Select
            id="setting-region"
            value={current.defaultRegion}
            onChange={(e) =>
              update.mutate(
                { defaultRegion: e.target.value as Region },
                { onSuccess: () => toast.success(t("settings.saved")), onError },
              )
            }
          >
            {REGIONS.map((r) => (
              <option key={r} value={r}>
                {t(`regions.${r}`)}
              </option>
            ))}
          </Select>
        </SettingRow>
        <SettingRow
          label={t("settings.activeProfile")}
          hint={t("settings.activeProfileHint")}
          htmlFor="setting-profile"
        >
          <Select
            id="setting-profile"
            value={current.activeProfileId ?? ""}
            disabled={(profiles.data?.length ?? 0) === 0}
            onChange={(e) =>
              setActive.mutate(e.target.value || null, {
                onSuccess: () => toast.success(t("settings.saved")),
                onError,
              })
            }
          >
            {(profiles.data?.length ?? 0) === 0 && (
              <option value="">{t("profileSwitcher.none")}</option>
            )}
            {profiles.data?.map((p) => (
              <option key={p.id} value={p.id}>
                {p.characterName} ({t(`regions.${p.region}`)})
              </option>
            ))}
          </Select>
        </SettingRow>
      </Section>

      <AppearanceSection />

      <MarketFeesSection key={JSON.stringify(current.marketFees)} fees={current.marketFees} />

      <CaptureSection enabled={current.captureEnabled} />

      <BackupSection />

      <Section title={t("settings.diagnostics")}>
        {system.data ? (
          <Panel className="px-5 py-1">
            <dl>
              <DiagnosticRow label={t("settings.version")} value={system.data.appVersion} />
              <DiagnosticRow
                label={t("settings.database")}
                value={system.data.databasePath}
                copyable
              />
              <DiagnosticRow label={t("settings.logs")} value={system.data.logDir} copyable />
              <DiagnosticRow
                label={t("settings.sources")}
                value={
                  sources.data
                    ? t("settings.sourcesValue", {
                        count: sources.data.length,
                        official: sources.data.filter((s) => s.isOfficial).length,
                        community: sources.data.filter((s) => !s.isOfficial).length,
                      })
                    : t("common.noData")
                }
              />
              <DiagnosticRow
                label={t("settings.catalog")}
                value={
                  catalog.data && catalog.data.itemCount > 0
                    ? t("settings.catalogValue", {
                        count: catalog.data.itemCount,
                        date: formatDateTime(catalog.data.importedAt, i18n.language) ?? "",
                      })
                    : t("settings.catalogEmpty")
                }
              />
              <IconCacheRow />
            </dl>
          </Panel>
        ) : system.error ? (
          <ErrorState error={system.error} onRetry={() => void system.refetch()} />
        ) : (
          <LoadingState />
        )}
      </Section>

      <Section title={t("settings.about")}>
        <p className="max-w-[68ch] text-[13px] leading-relaxed text-fg-secondary">
          {t("settings.aboutBody")}
        </p>
      </Section>
    </Page>
  );
}
