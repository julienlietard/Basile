import { ArrowLeft, Columns2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Link, useSearchParams } from "react-router";
import {
  EQUIPMENT_SLOTS,
  REGIONS,
  type Build,
  type BuildCost,
  type Region,
} from "@/core/contracts";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { Field, Select } from "@/components/ui/Field";
import { Panel } from "@/components/ui/Panel";
import { EmptyState, ErrorState, LoadingState } from "@/components/feedback/States";
import { cn } from "@/core/utils/cn";
import { formatNumber } from "@/core/utils/format";
import { useDefaultMarketRegion } from "@/modules/market/api";
import { ItemIcon } from "@/modules/market/ItemIcon";
import { itemName, tierLabel } from "@/modules/market/items";
import { useBuildCost, useBuilds } from "./api";
import { completeTotal, itemPowerDelta, slotOf } from "./logic";

function signed(value: number, locale: string): string {
  const formatted = formatNumber(Math.abs(value), locale) ?? "";
  return value > 0 ? `+${formatted}` : value < 0 ? `−${formatted}` : formatted;
}

function SlotCell({ build, slot }: { build: Build; slot: (typeof EQUIPMENT_SLOTS)[number] }) {
  const { t, i18n } = useTranslation();
  const s = slotOf(build, slot);
  if (!s) return <span className="text-[13px] text-fg-muted">{t("builds.emptySlot")}</span>;
  const tier = s.item ? tierLabel(s.item) : null;
  return (
    <div className="flex items-start gap-2">
      <ItemIcon itemId={s.itemId} quality={s.quality} size={36} className="-my-1" />
      {tier && <span className="tabular font-display text-[15px] text-secondary">{tier}</span>}
      <div className="min-w-0">
        <p className="text-[13px] text-fg">{s.item ? itemName(s.item, i18n.language) : s.itemId}</p>
        <p className="tabular text-[11.5px] text-fg-muted">
          {s.item?.itemPower != null && t("builds.picker.itemPower", { value: s.item.itemPower })}
          {s.quality > 1 && <> {t(`qualities.q${s.quality as 1}`)}</>}
        </p>
      </div>
    </div>
  );
}

function CostCell({ cost, loading }: { cost: BuildCost | undefined; loading: boolean }) {
  const { t, i18n } = useTranslation();
  if (loading) return <span className="text-[13px] text-fg-muted">{t("common.loading")}</span>;
  if (!cost || cost.lines.every((l) => l.unitPrice === null))
    return <span className="text-[13px] text-fg-muted">{t("common.noData")}</span>;
  return (
    <span className="tabular text-sm text-fg">
      {formatNumber(cost.knownTotal, i18n.language)}
      {cost.missing > 0 && (
        <span className="ml-1.5 text-[12px] text-warning">{t("builds.compare.incomplete")}</span>
      )}
    </span>
  );
}

function Comparison({ left, right, region }: { left: Build; right: Build; region: Region | null }) {
  const { t, i18n } = useTranslation();
  const leftCost = useBuildCost(left.id, region);
  const rightCost = useBuildCost(right.id, region);
  const a = completeTotal(leftCost.data);
  const b = completeTotal(rightCost.data);

  const delta = (value: number | null) =>
    value === null ? (
      <span className="text-fg-muted">—</span>
    ) : value === 0 ? (
      <span className="text-fg-muted">{t("builds.compare.same")}</span>
    ) : (
      <span className={cn("tabular", value > 0 ? "text-success" : "text-danger")}>
        {signed(value, i18n.language)}
      </span>
    );

  return (
    <Panel className="overflow-x-auto">
      <table className="w-full min-w-[640px] border-collapse">
        <thead>
          <tr className="text-left text-[12px] text-fg-muted">
            <th scope="col" className="w-32 px-5 pt-4 pb-2 font-medium">
              {t("builds.compare.slot")}
            </th>
            <th scope="col" className="px-5 pt-4 pb-2 font-medium">
              <Link to={`/builds/${left.id}`} className="text-fg hover:underline">
                {left.name}
              </Link>
            </th>
            <th scope="col" className="px-5 pt-4 pb-2 font-medium">
              <Link to={`/builds/${right.id}`} className="text-fg hover:underline">
                {right.name}
              </Link>
            </th>
            <th scope="col" className="w-28 px-5 pt-4 pb-2 text-right font-medium">
              {t("builds.compare.difference")}
            </th>
          </tr>
        </thead>
        <tbody>
          {EQUIPMENT_SLOTS.map((slot) => (
            <tr key={slot} className="border-t border-line-subtle align-top">
              <th
                scope="row"
                className="px-5 py-2.5 text-left text-[12.5px] font-normal text-fg-secondary"
              >
                {t(`builds.slots.${slot}`)}
              </th>
              <td className="px-5 py-2.5">
                <SlotCell build={left} slot={slot} />
              </td>
              <td className="px-5 py-2.5">
                <SlotCell build={right} slot={slot} />
              </td>
              <td className="px-5 py-2.5 text-right text-[13px]">
                {delta(itemPowerDelta(slotOf(left, slot), slotOf(right, slot)))}
              </td>
            </tr>
          ))}
          <tr className="border-t border-line">
            <th
              scope="row"
              className="px-5 py-3 text-left text-[12.5px] font-medium text-fg-secondary"
            >
              {t("builds.compare.cost")}
            </th>
            <td className="px-5 py-3">
              <CostCell cost={leftCost.data} loading={leftCost.isLoading} />
            </td>
            <td className="px-5 py-3">
              <CostCell cost={rightCost.data} loading={rightCost.isLoading} />
            </td>
            <td className="px-5 py-3 text-right text-[13px]">
              {/* A lower cost is better: show the change from left to right as is. */}
              {a === null || b === null ? (
                <span className="text-fg-muted">—</span>
              ) : (
                <span className="tabular text-fg">{signed(b - a, i18n.language)}</span>
              )}
            </td>
          </tr>
        </tbody>
      </table>
      <p className="px-5 pt-1 pb-4 text-[12px] text-fg-muted">
        {t("builds.detail.itemPowerHint")} {t("builds.cost.hint")}
      </p>
    </Panel>
  );
}

export function ComparePage() {
  const { t } = useTranslation();
  const builds = useBuilds();
  const [params, setParams] = useSearchParams();
  const defaultRegion = useDefaultMarketRegion();
  const region = (params.get("region") as Region | null) ?? defaultRegion;
  const all = builds.data ?? [];
  const leftId = params.get("a") ?? "";
  const rightId = params.get("b") ?? "";
  const left = all.find((b) => b.id === leftId) ?? null;
  const right = all.find((b) => b.id === rightId) ?? null;

  const setParam = (key: string, value: string) => {
    const next = new URLSearchParams(params);
    if (value) next.set(key, value);
    else next.delete(key);
    setParams(next, { replace: true });
  };

  const picker = (key: "a" | "b", label: string, value: string) => (
    <Field label={label} className="min-w-56 flex-1">
      {(p) => (
        <Select {...p} value={value} onChange={(e) => setParam(key, e.target.value)}>
          <option value="">{t("builds.compare.choose")}</option>
          {all.map((b) => (
            <option key={b.id} value={b.id}>
              {b.name}
            </option>
          ))}
        </Select>
      )}
    </Field>
  );

  return (
    <Page>
      <Link
        to="/builds"
        className="mb-4 inline-flex items-center gap-1.5 text-[13px] text-fg-secondary hover:text-fg [&_svg]:size-4"
      >
        <ArrowLeft aria-hidden />
        {t("builds.compare.back")}
      </Link>
      <PageHeader title={t("builds.compare.title")} subtitle={t("builds.compare.subtitle")} />
      {builds.isLoading ? (
        <LoadingState />
      ) : builds.error ? (
        <ErrorState error={builds.error} onRetry={() => void builds.refetch()} />
      ) : all.length < 2 ? (
        <EmptyState
          icon={<Columns2 />}
          title={t("builds.compare.notEnoughTitle")}
          body={t("builds.compare.notEnoughBody")}
        />
      ) : (
        <>
          <div className="mb-5 flex flex-wrap items-end gap-3">
            {picker("a", t("builds.compare.left"), leftId)}
            {picker("b", t("builds.compare.right"), rightId)}
            <Field label={t("builds.cost.region")} className="w-40">
              {(p) => (
                <Select
                  {...p}
                  value={region ?? ""}
                  onChange={(e) => setParam("region", e.target.value)}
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
          {left && right && left.id !== right.id ? (
            <Comparison left={left} right={right} region={region} />
          ) : (
            <p className="text-[13px] text-fg-muted">{t("builds.compare.pickTwo")}</p>
          )}
        </>
      )}
    </Page>
  );
}
