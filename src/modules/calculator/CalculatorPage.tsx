import { useState, type ReactNode } from "react";
import { Link, useSearchParams } from "react-router";
import { Settings2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { Field, Input, Select } from "@/components/ui/Field";
import { Panel, PanelHeader } from "@/components/ui/Panel";
import { LoadingState } from "@/components/feedback/States";
import { cn } from "@/core/utils/cn";
import { formatNumber, parseOptionalInteger } from "@/core/utils/format";
import { useItem } from "@/modules/market/api";
import { itemName } from "@/modules/market/items";
import { useSettings } from "@/modules/settings/api";
import { computeMargin, type BuyMode, type SellMode } from "./margin";

function pct(value: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 2 }).format(
    value / 100,
  );
}

function numeric(raw: string): number | null {
  const parsed = parseOptionalInteger(raw);
  return parsed === "invalid" ? null : parsed;
}

function PrefillNote({ itemId }: { itemId: string }) {
  const { t, i18n } = useTranslation();
  const item = useItem(itemId);
  if (!item.data) return null;
  return (
    <p className="mb-5 rounded-control border border-line-subtle bg-surface px-4 py-2.5 text-[13px] text-fg-secondary">
      {t("calculator.prefilled", { name: itemName(item.data.item, i18n.language) })}
    </p>
  );
}

function Line({
  label,
  value,
  tone,
  strong,
}: {
  label: ReactNode;
  value: string;
  tone?: "success" | "danger";
  strong?: boolean;
}) {
  return (
    <div className={cn("flex items-baseline justify-between gap-4 py-1.5", strong && "pt-3")}>
      <dt className={cn("text-[13px]", strong ? "font-medium text-fg" : "text-fg-secondary")}>
        {label}
      </dt>
      <dd
        className={cn(
          "tabular",
          strong ? "font-display text-[22px]" : "text-sm",
          tone === "success" ? "text-success" : tone === "danger" ? "text-danger" : "text-fg",
        )}
      >
        {value}
      </dd>
    </div>
  );
}

export function CalculatorPage() {
  const { t, i18n } = useTranslation();
  const settings = useSettings();
  const [params] = useSearchParams();
  const prefillItem = params.get("item");

  const [buyPrice, setBuyPrice] = useState(params.get("buy") ?? "");
  const [sellPrice, setSellPrice] = useState(params.get("sell") ?? "");
  const [buyMode, setBuyMode] = useState<BuyMode>("instant");
  // Prefilled prices come from the item page: the lowest sell order (bought instantly) and the
  // highest buy order, which is an instant sale — no order setup fee.
  const [sellMode, setSellMode] = useState<SellMode>(params.get("sell") ? "instant" : "order");
  const [quantity, setQuantity] = useState("1");
  const [otherCosts, setOtherCosts] = useState("");
  const [premiumOverride, setPremium] = useState<boolean | null>(null);

  if (!settings.data) {
    return (
      <Page>
        <PageHeader title={t("calculator.title")} subtitle={t("calculator.subtitle")} />
        <LoadingState />
      </Page>
    );
  }

  const fees = settings.data.marketFees;
  const premium = premiumOverride ?? fees.premium;
  const locale = i18n.language;
  const money = (v: number) => formatNumber(Math.round(v), locale) ?? "";
  const invalid = (raw: string) => parseOptionalInteger(raw) === "invalid";

  const result = computeMargin(
    {
      buyPrice: numeric(buyPrice),
      buyMode,
      sellPrice: numeric(sellPrice),
      sellMode,
      quantity: numeric(quantity),
      otherCosts: numeric(otherCosts),
      premium,
    },
    fees,
  );

  const numberInput =
    (value: string, set: (v: string) => void) =>
    (p: { id: string; "aria-invalid": boolean; "aria-describedby"?: string }) => (
      <Input
        {...p}
        inputMode="numeric"
        autoComplete="off"
        className="tabular"
        value={value}
        onChange={(e) => set(e.target.value)}
      />
    );
  const invalidMsg = (raw: string) => (invalid(raw) ? t("validation.invalidNumber") : undefined);

  return (
    <Page>
      <PageHeader title={t("calculator.title")} subtitle={t("calculator.subtitle")} />
      {prefillItem && <PrefillNote itemId={prefillItem} />}
      <div className="grid grid-cols-[minmax(0,1fr)_340px] items-start gap-6">
        <div className="flex flex-col gap-5">
          <Panel className="px-5 pb-5">
            <PanelHeader className="px-0" title={t("calculator.buy")} />
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("calculator.unitPrice")} error={invalidMsg(buyPrice)}>
                {numberInput(buyPrice, setBuyPrice)}
              </Field>
              <Field label={t("calculator.mode")}>
                {(p) => (
                  <Select
                    {...p}
                    value={buyMode}
                    onChange={(e) => setBuyMode(e.target.value as BuyMode)}
                  >
                    <option value="instant">{t("calculator.buyInstant")}</option>
                    <option value="order">{t("calculator.buyOrder")}</option>
                  </Select>
                )}
              </Field>
            </div>
          </Panel>
          <Panel className="px-5 pb-5">
            <PanelHeader className="px-0" title={t("calculator.sell")} />
            <div className="grid grid-cols-2 gap-3">
              <Field label={t("calculator.unitPrice")} error={invalidMsg(sellPrice)}>
                {numberInput(sellPrice, setSellPrice)}
              </Field>
              <Field label={t("calculator.mode")}>
                {(p) => (
                  <Select
                    {...p}
                    value={sellMode}
                    onChange={(e) => setSellMode(e.target.value as SellMode)}
                  >
                    <option value="instant">{t("calculator.sellInstant")}</option>
                    <option value="order">{t("calculator.sellOrder")}</option>
                  </Select>
                )}
              </Field>
            </div>
          </Panel>
          <Panel className="grid grid-cols-2 gap-3 px-5 py-5">
            <Field label={t("calculator.quantity")} error={invalidMsg(quantity)}>
              {numberInput(quantity, setQuantity)}
            </Field>
            <Field
              label={t("calculator.otherCosts")}
              optional
              hint={t("calculator.otherCostsHint")}
              error={invalidMsg(otherCosts)}
            >
              {numberInput(otherCosts, setOtherCosts)}
            </Field>
            <label className="col-span-2 flex items-center gap-2.5 text-sm text-fg">
              <input
                type="checkbox"
                className="size-4 accent-(--bn-primary-fill)"
                checked={premium}
                onChange={(e) => setPremium(e.target.checked)}
              />
              {t("calculator.premium")}
            </label>
          </Panel>
        </div>

        <Panel className="sticky top-6 px-5 pb-5" aria-live="polite">
          <PanelHeader className="px-0" title={t("calculator.results")} />
          {result ? (
            <dl className="divide-y divide-line-subtle">
              <div className="pb-2">
                <Line label={t("calculator.grossRevenue")} value={money(result.grossRevenue)} />
                {result.sellSetupFee > 0 && (
                  <Line
                    label={t("calculator.sellSetupFee", { pct: pct(result.setupFeePct, locale) })}
                    value={`− ${money(result.sellSetupFee)}`}
                  />
                )}
                <Line
                  label={t("calculator.salesTax", { pct: pct(result.salesTaxPct, locale) })}
                  value={`− ${money(result.salesTax)}`}
                />
                <Line label={t("calculator.purchaseCost")} value={`− ${money(result.purchase)}`} />
                {result.buySetupFee > 0 && (
                  <Line
                    label={t("calculator.buySetupFee", { pct: pct(result.setupFeePct, locale) })}
                    value={`− ${money(result.buySetupFee)}`}
                  />
                )}
                {result.otherCosts > 0 && (
                  <Line
                    label={t("calculator.otherCostsLine")}
                    value={`− ${money(result.otherCosts)}`}
                  />
                )}
              </div>
              <div>
                <Line
                  strong
                  label={t("calculator.profit")}
                  value={money(result.profit)}
                  tone={result.profit >= 0 ? "success" : "danger"}
                />
                <p className="text-right text-[12px] text-fg-muted">
                  {t("calculator.perUnit", { value: money(result.profitPerUnit) })}
                </p>
                {result.margin !== null && (
                  <Line
                    label={t("calculator.margin")}
                    value={new Intl.NumberFormat(locale, {
                      style: "percent",
                      maximumFractionDigits: 1,
                    }).format(result.margin)}
                  />
                )}
              </div>
            </dl>
          ) : (
            <p className="py-4 text-[13px] text-fg-muted">{t("calculator.incomplete")}</p>
          )}
          <div className="mt-4 border-t border-line-subtle pt-3 text-[12px] text-fg-muted">
            <p>
              {t("calculator.feesNote", {
                setup: pct(fees.setupFeePct, locale),
                tax: pct(premium ? fees.salesTaxPremiumPct : fees.salesTaxStandardPct, locale),
              })}{" "}
              <Link
                to="/settings"
                className="inline-flex items-center gap-1 text-primary hover:underline"
              >
                <Settings2 className="size-3.5" aria-hidden />
                {t("calculator.editFees")}
              </Link>
            </p>
            <p className="mt-1">{t("calculator.roundingNote")}</p>
          </div>
        </Panel>
      </div>
    </Page>
  );
}
