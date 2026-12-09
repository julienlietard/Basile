import type { ReactNode } from "react";
import { useTranslation } from "react-i18next";
import type { CatalogItem, EquipmentSlot } from "@/core/contracts";
import { cn } from "@/core/utils/cn";
import { ItemIcon } from "@/modules/market/ItemIcon";
import { itemName, tierLabel } from "@/modules/market/items";
import { LOADOUT_ROWS } from "./logic";

/** The in-game equipment window: a 3 × 4 grid with the mount alone on the last row. */
export function Loadout({
  renderSlot,
  label,
}: {
  renderSlot: (slot: EquipmentSlot) => ReactNode;
  label: string;
}) {
  return (
    <div role="list" aria-label={label} className="grid grid-cols-3 gap-2.5">
      {LOADOUT_ROWS.flat().map((slot, index) =>
        slot ? (
          <div role="listitem" key={slot} className="min-w-0">
            {renderSlot(slot)}
          </div>
        ) : (
          <div key={`gap-${index}`} aria-hidden />
        ),
      )}
    </div>
  );
}

interface SlotTileProps {
  slot: EquipmentSlot;
  /** Catalogue entry; `null` when the slot holds an item unknown to the catalogue. */
  item: CatalogItem | null;
  itemId: string | null;
  quality: number | null;
  blocked?: boolean;
  /** Bottom row: buttons or a link. */
  footer?: ReactNode;
  className?: string;
}

export function SlotTile({
  slot,
  item,
  itemId,
  quality,
  blocked = false,
  footer,
  className,
}: SlotTileProps) {
  const { t, i18n } = useTranslation();
  const empty = itemId === null;
  const tier = item ? tierLabel(item) : null;
  return (
    <div
      className={cn(
        "flex h-full min-h-[132px] flex-col rounded-panel border p-3",
        empty ? "border-dashed border-line bg-bg/40" : "border-line-subtle bg-surface-raised/60",
        blocked &&
          "bg-[repeating-linear-gradient(135deg,var(--bn-border-subtle)_0_1px,transparent_1px_9px)]",
        className,
      )}
    >
      <div className="flex items-center gap-2">
        <span className="text-[12px] text-fg-muted">{t(`builds.slots.${slot}`)}</span>
        {quality !== null && quality > 1 && (
          <span className="ml-auto text-[11.5px] text-fg-secondary">
            {t(`qualities.q${quality as 1}`)}
          </span>
        )}
      </div>
      <div className="mt-1.5 flex min-h-0 flex-1 items-start gap-2">
        {blocked ? (
          <p className="text-[12.5px] text-fg-muted">{t("builds.twoHandedBlocked")}</p>
        ) : empty ? (
          <p className="text-[13px] text-fg-muted">{t("builds.emptySlot")}</p>
        ) : (
          <>
            {itemId && (
              <ItemIcon itemId={itemId} quality={quality ?? 1} size={56} className="-ml-1" />
            )}
            <div className="min-w-0">
              {tier && (
                <p className="tabular font-display text-[16px] leading-none text-secondary">
                  {tier}
                </p>
              )}
              <p className="mt-1 line-clamp-2 text-[13px] leading-snug text-fg">
                {item ? itemName(item, i18n.language) : itemId}
              </p>
              {!item && (
                <p className="mt-0.5 text-[11.5px] text-warning">{t("builds.unknownItem")}</p>
              )}
              {item?.itemPower != null && (
                <p className="tabular mt-0.5 text-[11.5px] text-fg-muted">
                  {t("builds.picker.itemPower", { value: item.itemPower })}
                </p>
              )}
            </div>
          </>
        )}
      </div>
      {footer && <div className="mt-2 flex flex-wrap items-center gap-1">{footer}</div>}
    </div>
  );
}
