import { useState, type ReactNode } from "react";
import { Copy, Download, Upload } from "lucide-react";
import { useQueryClient } from "@tanstack/react-query";
import { open as openFileDialog, save as saveFileDialog } from "@tauri-apps/plugin-dialog";
import { useTranslation } from "react-i18next";
import { LANGUAGES, REGIONS, type Language, type Region } from "@/core/contracts";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { Select } from "@/components/ui/Field";
import { Panel } from "@/components/ui/Panel";
import { ErrorState, LoadingState } from "@/components/feedback/States";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { applyLanguage } from "@/core/i18n";
import { toast } from "@/core/stores/toast";
import { useDataSources } from "@/modules/dashboard/api";
import { useProfiles } from "@/modules/profile/api";
import {
  settingsApi,
  useSetActiveProfile,
  useSettings,
  useSystemInfo,
  useUpdateSettings,
} from "./api";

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
}: {
  label: string;
  value: string;
  copyable?: boolean;
}) {
  const { t } = useTranslation();
  return (
    <div className="flex items-center gap-4 border-b border-line-subtle py-3 last:border-b-0">
      <dt className="w-40 shrink-0 text-[13px] text-fg-muted">{label}</dt>
      <dd className="min-w-0 flex-1 truncate text-[13px] text-fg" title={value} data-selectable>
        {value}
      </dd>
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
    </Section>
  );
}

export function SettingsPage() {
  const { t, i18n } = useTranslation();
  const settings = useSettings();
  const profiles = useProfiles();
  const system = useSystemInfo();
  const sources = useDataSources();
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
                    ? t("settings.sourcesValue", { count: sources.data.length })
                    : t("common.noData")
                }
              />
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
