import { useTranslation } from "react-i18next";
import type { PlannedModuleKey } from "@/app/navigation";
import { plannedModules } from "@/app/navigation";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Panel } from "@/components/ui/Panel";

/**
 * Honest placeholder for modules scheduled in later phases: states what is
 * planned and shows no data at all (no fake prices, no mock content).
 */
export function PlannedModulePage({ moduleKey }: { moduleKey: PlannedModuleKey }) {
  const { t } = useTranslation();
  const Icon = plannedModules.find((m) => m.key === moduleKey)?.icon;
  const items = t(`planned.modules.${moduleKey}.items`, { returnObjects: true });
  const phase = t(`planned.modules.${moduleKey}.phase`);

  return (
    <Page>
      <PageHeader
        title={t(`planned.modules.${moduleKey}.title`)}
        subtitle={t(`planned.modules.${moduleKey}.description`)}
      />
      <Panel className="max-w-2xl px-6 py-6">
        <div className="flex items-center gap-3">
          {Icon && (
            <span className="flex size-9 items-center justify-center rounded-control bg-surface-raised text-fg-muted">
              <Icon className="size-4" aria-hidden />
            </span>
          )}
          <Badge tone="info">{t("planned.status", { phase })}</Badge>
        </div>
        <p className="mt-4 max-w-[60ch] text-sm text-fg-secondary">{t("planned.body")}</p>
        <h2 className="mt-6 text-[13px] font-semibold text-fg-secondary">
          {t("planned.upcoming")}
        </h2>
        <ul className="mt-2 flex flex-col gap-1.5">
          {items.map((item) => (
            <li key={item} className="flex items-baseline gap-2.5 text-[13.5px] text-fg">
              <span
                aria-hidden
                className="size-1 shrink-0 translate-y-[-2px] rounded-full bg-fg-muted"
              />
              {item}
            </li>
          ))}
        </ul>
      </Panel>
    </Page>
  );
}
