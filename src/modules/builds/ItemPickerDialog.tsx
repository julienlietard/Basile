import { useState } from "react";
import { Search } from "lucide-react";
import { useTranslation } from "react-i18next";
import { QUALITIES, type CatalogItem, type EquipmentSlot } from "@/core/contracts";
import { Dialog } from "@/components/ui/Dialog";
import { Field, Input, Select } from "@/components/ui/Field";
import { EmptyState, ErrorState, LoadingState } from "@/components/feedback/States";
import { useItemSearch } from "@/modules/market/api";
import { ItemIcon } from "@/modules/market/ItemIcon";
import { itemName, tierLabel } from "@/modules/market/items";

const TIERS = [1, 2, 3, 4, 5, 6, 7, 8];
const ENCHANTMENTS = [0, 1, 2, 3, 4];

function parseFilter(value: string): number | null {
  return value === "" ? null : Number(value);
}

function Results({
  slot,
  text,
  tier,
  enchantment,
  quality,
  onPick,
}: {
  slot: EquipmentSlot;
  text: string;
  tier: number | null;
  enchantment: number | null;
  quality: number;
  onPick: (item: CatalogItem) => void;
}) {
  const { t, i18n } = useTranslation();
  const enabled = text.trim().length >= 2 || tier !== null;
  const results = useItemSearch(text.trim(), tier, enchantment, enabled, slot);

  if (!enabled)
    return <p className="py-6 text-[13px] text-fg-muted">{t("builds.picker.typeToSearch")}</p>;
  if (results.isLoading) return <LoadingState />;
  if (results.error)
    return <ErrorState error={results.error} onRetry={() => void results.refetch()} />;
  const items = results.data ?? [];
  if (items.length === 0) return <EmptyState title={t("builds.picker.empty")} />;
  return (
    <ul className="-mx-2 flex flex-col" aria-label={t("builds.picker.search")}>
      {items.map((item) => (
        <li key={item.itemId}>
          <button
            type="button"
            onClick={() => onPick(item)}
            className="flex w-full items-center gap-3 rounded-control px-2 py-2 text-left transition-colors duration-(--bn-duration) hover:bg-surface-hover focus-visible:bg-surface-hover focus-visible:outline-none"
          >
            <ItemIcon itemId={item.itemId} quality={quality} size={32} />
            <span className="tabular w-8 shrink-0 text-right font-display text-[15px] text-secondary">
              {tierLabel(item) ?? ""}
            </span>
            <span className="min-w-0 flex-1 truncate text-sm text-fg">
              {itemName(item, i18n.language)}
            </span>
            {item.itemPower !== null && (
              <span className="tabular text-[12px] text-fg-muted">
                {t("builds.picker.itemPower", { value: item.itemPower })}
              </span>
            )}
          </button>
        </li>
      ))}
    </ul>
  );
}

export function ItemPickerDialog({
  slot,
  initialQuality,
  onPick,
  onClose,
}: {
  slot: EquipmentSlot | null;
  initialQuality: number;
  onPick: (item: CatalogItem, quality: number) => void;
  onClose: () => void;
}) {
  const { t } = useTranslation();
  const [text, setText] = useState("");
  const [tier, setTier] = useState<number | null>(null);
  const [enchantment, setEnchantment] = useState<number | null>(null);
  const [quality, setQuality] = useState(initialQuality);

  return (
    <Dialog
      open={slot !== null}
      onOpenChange={(open) => !open && onClose()}
      title={slot ? t("builds.picker.title", { slot: t(`builds.slots.${slot}`) }) : ""}
      className="w-[min(600px,calc(100vw-48px))]"
    >
      {slot && (
        <div className="flex flex-col gap-4">
          <div className="relative">
            <Search
              aria-hidden
              className="pointer-events-none absolute top-1/2 left-3 size-4 -translate-y-1/2 text-fg-muted"
            />
            <Input
              type="search"
              autoFocus
              aria-label={t("builds.picker.search")}
              placeholder={t("builds.picker.placeholder")}
              className="pl-9"
              value={text}
              onChange={(e) => setText(e.target.value)}
            />
          </div>
          <div className="grid grid-cols-3 gap-3">
            <Field label={t("builds.picker.tier")}>
              {(p) => (
                <Select
                  {...p}
                  value={tier ?? ""}
                  onChange={(e) => setTier(parseFilter(e.target.value))}
                >
                  <option value="">{t("builds.picker.all")}</option>
                  {TIERS.map((n) => (
                    <option key={n} value={n}>
                      {n}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label={t("builds.picker.enchantment")}>
              {(p) => (
                <Select
                  {...p}
                  value={enchantment ?? ""}
                  onChange={(e) => setEnchantment(parseFilter(e.target.value))}
                >
                  <option value="">{t("builds.picker.all")}</option>
                  {ENCHANTMENTS.map((n) => (
                    <option key={n} value={n}>
                      .{n}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
            <Field label={t("builds.editor.quality")}>
              {(p) => (
                <Select {...p} value={quality} onChange={(e) => setQuality(Number(e.target.value))}>
                  {QUALITIES.map((q) => (
                    <option key={q} value={q}>
                      {t(`qualities.q${q}`)}
                    </option>
                  ))}
                </Select>
              )}
            </Field>
          </div>
          <div className="max-h-[340px] min-h-[120px] overflow-y-auto">
            <Results
              slot={slot}
              text={text}
              tier={tier}
              enchantment={enchantment}
              quality={quality}
              onPick={(item) => onPick(item, quality)}
            />
          </div>
        </div>
      )}
    </Dialog>
  );
}
