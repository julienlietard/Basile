import { useState } from "react";
import { ChevronDown, ChevronRight, Radio, Settings } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link } from "react-router";
import type { BankView } from "@/core/contracts";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { Panel, PanelHeader } from "@/components/ui/Panel";
import { LoadingState } from "@/components/feedback/States";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { toast } from "@/core/stores/toast";
import { formatNumber } from "@/core/utils/format";
import { useCatalogStatus, useImportCatalog } from "@/modules/market/api";
import { formatAge } from "@/modules/market/freshness";
import { ItemIcon } from "@/modules/market/ItemIcon";
import { itemName, tierLabel } from "@/modules/market/items";
import { useGameOverview } from "./api";

/** Shown when banks were read but the catalogue cannot name their items yet. */
function CatalogNotice() {
  const { t } = useTranslation();
  const status = useCatalogStatus();
  const importCatalog = useImportCatalog();
  const errorMessage = useErrorMessage();
  if (!status.data || (status.data.itemCount > 0 && status.data.indexedCount > 0)) return null;
  return (
    <div className="mx-5 mb-3 flex flex-wrap items-center gap-3 rounded-control border border-warning/30 bg-warning-soft px-3 py-2">
      <p className="flex-1 text-[13px] text-fg">{t("netWorth.game.catalogNeeded")}</p>
      <Button
        size="sm"
        disabled={importCatalog.isPending}
        onClick={() =>
          importCatalog.mutate(undefined, {
            onSuccess: (s) => toast.success(t("market.catalog.imported", { count: s.itemCount })),
            onError: (e) => toast.error(errorMessage(e)),
          })
        }
      >
        {importCatalog.isPending ? t("builds.catalog.downloading") : t("builds.catalog.update")}
      </Button>
    </div>
  );
}

function Bank({ bank }: { bank: BankView }) {
  const { t, i18n } = useTranslation();
  const [open, setOpen] = useState(false);
  const money = (n: number) => formatNumber(n, i18n.language) ?? "";
  const latest =
    bank.tabs
      .map((tab) => tab.observedAt)
      .sort()
      .at(-1) ?? null;
  const name = bank.zoneName ?? t("netWorth.game.zone", { id: bank.zoneId });
  return (
    <li className="border-t border-line-subtle">
      <button
        type="button"
        aria-expanded={open}
        onClick={() => setOpen((o) => !o)}
        className="flex w-full items-center gap-3 px-5 py-3 text-left transition-colors duration-(--bn-duration) hover:bg-surface-hover/50"
      >
        {open ? (
          <ChevronDown className="size-4 text-fg-muted" aria-hidden />
        ) : (
          <ChevronRight className="size-4 text-fg-muted" aria-hidden />
        )}
        <span className="min-w-0 flex-1">
          <span className="block text-sm text-fg">{name}</span>
          <span className="block text-[12px] text-fg-muted">
            {t("netWorth.game.tabs", { count: bank.tabs.length })}
          </span>
          {latest && (
            <span className="block text-[12px] text-fg-muted">
              {t("netWorth.game.seen", { age: formatAge(latest, i18n.language) ?? "" })}
            </span>
          )}
        </span>
        <span className="text-right">
          <span className="tabular block text-sm text-fg">{money(bank.knownValue)}</span>
          {bank.unknownItems > 0 && (
            <span className="block text-[11.5px] text-fg-muted">
              {t("netWorth.game.unknownShort", { count: bank.unknownItems })}
            </span>
          )}
        </span>
      </button>
      {open &&
        bank.tabs.map((tab) => (
          <div key={tab.tabIndex} className="px-5 pb-3">
            <p className="flex items-center gap-2 pt-1 pb-2 text-[12.5px] text-fg-secondary">
              <span className="font-medium">
                {tab.tabName && !tab.tabName.startsWith("@")
                  ? tab.tabName
                  : t("netWorth.game.tab", { n: tab.tabIndex + 1 })}
              </span>
              <span className="tabular ml-auto">{money(tab.knownValue)}</span>
            </p>
            <table className="w-full border-collapse text-[13px]">
              <caption className="sr-only">
                {t("netWorth.game.tabCaption", {
                  bank: name,
                  tab: tab.tabName ?? t("netWorth.game.tab", { n: tab.tabIndex + 1 }),
                })}
              </caption>
              <thead className="sr-only">
                <tr>
                  <th scope="col">{t("netWorth.game.item")}</th>
                  <th scope="col">{t("netWorth.game.quantity")}</th>
                  <th scope="col">{t("netWorth.game.value")}</th>
                </tr>
              </thead>
              <tbody>
                {tab.items.map((stack, i) => (
                  <tr key={i} className="border-t border-line-subtle/60">
                    <td className="py-1.5 pr-3">
                      <span className="flex items-center gap-2.5">
                        {stack.item ? (
                          <ItemIcon
                            itemId={stack.item.itemId}
                            quality={stack.quality ?? 1}
                            size={28}
                          />
                        ) : (
                          <span aria-hidden className="size-7 shrink-0" />
                        )}
                        {stack.item && tierLabel(stack.item) && (
                          <span className="tabular font-display text-secondary">
                            {tierLabel(stack.item)}
                          </span>
                        )}
                        <span className={stack.item ? "text-fg" : "text-fg-muted"}>
                          {stack.item
                            ? itemName(stack.item, i18n.language)
                            : t("netWorth.game.unknownItem")}
                        </span>
                      </span>
                    </td>
                    <td className="tabular w-16 py-1.5 text-right text-fg-secondary">
                      ×{formatNumber(stack.quantity, i18n.language)}
                    </td>
                    <td className="tabular w-32 py-1.5 text-right">
                      {stack.totalValue === null ? (
                        <span className="text-[12px] text-fg-muted">
                          {t("netWorth.game.noValue")}
                        </span>
                      ) : (
                        <span className="text-fg">{money(stack.totalValue)}</span>
                      )}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        ))}
    </li>
  );
}

/** Purse and banks read from the game by the capture, refreshed while the game runs. */
export function GameDataPanel({ profileId }: { profileId: string }) {
  const { t, i18n } = useTranslation();
  const overview = useGameOverview(profileId);
  const data = overview.data;
  const money = (n: number) => formatNumber(n, i18n.language) ?? "";

  return (
    <Panel className="mb-6 pb-2">
      <PanelHeader
        icon={<Radio />}
        title={t("netWorth.game.title")}
        actions={<Badge tone="info">{t("netWorth.game.badge")}</Badge>}
      />
      {overview.isLoading ? (
        <LoadingState className="px-5" />
      ) : !data?.character ? (
        <div className="px-5 pb-4">
          <p className="text-sm text-fg">{t("netWorth.game.emptyTitle")}</p>
          <p className="mt-1 max-w-[68ch] text-[13px] text-fg-secondary">
            {t("netWorth.game.emptyBody")}
          </p>
          <Link
            to="/settings"
            className="mt-3 inline-flex h-8 items-center gap-2 rounded-control border border-line bg-surface-raised px-3 text-[13px] text-fg hover:bg-surface-hover [&_svg]:size-4"
          >
            <Settings aria-hidden />
            {t("netWorth.game.openSettings")}
          </Link>
        </div>
      ) : (
        <>
          <dl className="flex flex-wrap gap-x-12 gap-y-3 px-5 pb-4">
            <div>
              <dt className="text-[12.5px] text-fg-muted">{t("netWorth.game.purse")}</dt>
              <dd className="tabular font-display text-[26px] leading-tight text-fg">
                {money(data.character.silver)}
              </dd>
            </div>
            <div>
              <dt className="text-[12.5px] text-fg-muted">{t("netWorth.game.banks")}</dt>
              <dd className="tabular font-display text-[26px] leading-tight text-fg">
                {data.banks.length > 0 ? (
                  money(data.bankValue)
                ) : (
                  <span className="text-[15px] text-fg-muted">{t("netWorth.game.noBank")}</span>
                )}
              </dd>
            </div>
            {data.equipment && (
              <div>
                <dt className="text-[12.5px] text-fg-muted">{t("netWorth.game.gear")}</dt>
                <dd className="tabular font-display text-[26px] leading-tight text-fg">
                  {/* Nothing valued yet (gear seen before values were read): unknown, not 0. */}
                  {data.equipment.knownValue === 0 && data.equipment.unknownItems > 0 ? (
                    <span className="text-[15px] text-fg-muted">
                      {t("netWorth.game.gearUnknown")}
                    </span>
                  ) : (
                    money(data.equipment.knownValue)
                  )}
                </dd>
              </div>
            )}
            {data.character.gold !== null && (
              <div>
                <dt className="text-[12.5px] text-fg-muted">{t("netWorth.game.gold")}</dt>
                <dd className="tabular text-lg text-fg">{money(data.character.gold)}</dd>
              </div>
            )}
            <div className="self-end text-[12px] text-fg-muted">
              {t("netWorth.game.seen", {
                age: formatAge(data.character.observedAt, i18n.language) ?? "",
              })}
            </div>
          </dl>
          {data.bankUnknownItems > 0 && (
            <p className="-mt-2 px-5 pb-3 text-[12.5px] text-fg-muted">
              {t("netWorth.game.unknownNote", { count: data.bankUnknownItems })}
            </p>
          )}
          {data.banks.length > 0 && <CatalogNotice />}
          {data.banks.length > 0 ? (
            <ul aria-label={t("netWorth.game.banks")}>
              {data.banks.map((bank) => (
                <Bank key={bank.zoneId} bank={bank} />
              ))}
            </ul>
          ) : (
            <p className="px-5 pb-3 text-[13px] text-fg-muted">{t("netWorth.game.noBankHint")}</p>
          )}
          {data.guildBanks.length > 0 && (
            <section aria-label={t("netWorth.game.guildBanks")} className="mt-2">
              <p className="px-5 pt-3 pb-1 text-[13px] font-semibold text-fg-secondary">
                {t("netWorth.game.guildBanks")}
              </p>
              <p className="px-5 pb-2 text-[12.5px] text-fg-muted">
                {t("netWorth.game.guildNote")}
              </p>
              <ul>
                {data.guildBanks.map((bank) => (
                  <Bank key={bank.zoneId} bank={bank} />
                ))}
              </ul>
            </section>
          )}
          <p className="px-5 pt-2 pb-2 text-[12px] text-fg-muted">{t("netWorth.game.hint")}</p>
        </>
      )}
    </Panel>
  );
}
