import { useTranslation } from "react-i18next";
import type { EquipmentView } from "@/core/contracts";
import { cn } from "@/core/utils/cn";
import { formatNumber } from "@/core/utils/format";
import { LOADOUT_ROWS } from "@/modules/builds/logic";
import { formatAge } from "@/modules/market/freshness";
import { ItemIcon } from "@/modules/market/ItemIcon";
import { itemName } from "@/modules/market/items";
import { monogram, nameColor } from "./emblem";

/**
 * Guild emblem drawn by Basile: a shield with the guild's monogram in its own colour.
 * The game does not publish guild crests, so this never pretends to be the official one
 * (the tooltip says so). Decorative: the guild name is always written next to it.
 */
export function GuildEmblem({
  name,
  size = 24,
  className,
}: {
  name: string;
  size?: number;
  className?: string;
}) {
  const { t } = useTranslation();
  return (
    <span
      title={t("character.visual.emblemTitle")}
      className={cn("inline-flex shrink-0", className)}
      style={{ color: nameColor(name) }}
    >
      <svg
        aria-hidden
        viewBox="0 0 40 46"
        width={size}
        height={(size * 46) / 40}
        className="overflow-visible"
      >
        <path
          d="M20 1.5 37.5 6.5V22c0 11.4-7.4 18.6-17.5 22.5C9.9 40.6 2.5 33.4 2.5 22V6.5Z"
          fill="currentColor"
          fillOpacity={0.2}
          stroke="currentColor"
          strokeWidth={2.2}
          strokeLinejoin="round"
        />
        <text
          x="20"
          y="24.5"
          textAnchor="middle"
          dominantBaseline="middle"
          className="fill-fg font-display font-semibold"
          fontSize={monogram(name).length > 1 ? 15 : 19}
        >
          {monogram(name)}
        </text>
      </svg>
    </span>
  );
}

/**
 * Round character medallion, echoing the in-game portrait frame. The game offers no portrait
 * image, so it shows the weapon in hand when known, otherwise the character's initial.
 */
export function CharacterMedallion({
  name,
  itemId = null,
  size = 72,
  className,
}: {
  name: string;
  itemId?: string | null;
  size?: number;
  className?: string;
}) {
  return (
    <span
      aria-hidden
      className={cn(
        "relative inline-flex shrink-0 items-center justify-center rounded-full border border-line bg-bg p-[3px]",
        className,
      )}
      style={{ width: size, height: size }}
    >
      <span className="flex size-full items-center justify-center overflow-hidden rounded-full border-2 border-secondary/70 bg-[radial-gradient(circle_at_50%_35%,var(--bn-surface-hover),var(--bn-surface)_70%)]">
        {itemId ? (
          <ItemIcon itemId={itemId} size={Math.round(size * 0.82)} />
        ) : (
          <span
            className="font-display leading-none font-medium text-secondary"
            style={{ fontSize: Math.round(size * 0.42) }}
          >
            {[...name][0]?.toLocaleUpperCase()}
          </span>
        )}
      </span>
    </span>
  );
}

/** Health or energy bar, coloured like the game's own. */
export function VitalBar({
  kind,
  value,
  max,
}: {
  kind: "health" | "energy";
  value: number;
  max: number;
}) {
  const { t, i18n } = useTranslation();
  const ratio = max > 0 ? Math.min(1, Math.max(0, value / max)) : 0;
  const label = t(`character.visual.${kind}`);
  const text = t("character.visual.vitalsValue", {
    value: formatNumber(value, i18n.language) ?? "",
    max: formatNumber(max, i18n.language) ?? "",
  });
  return (
    <div className="grid grid-cols-[88px_1fr_auto] items-center gap-3">
      <span className="text-[12px] text-fg-muted">{label}</span>
      <span
        role="meter"
        aria-label={label}
        aria-valuemin={0}
        aria-valuemax={max}
        aria-valuenow={value}
        aria-valuetext={text}
        className="h-2 overflow-hidden rounded-full bg-surface-hover"
      >
        <span
          className={cn("block h-full rounded-full", kind === "health" ? "bg-health" : "bg-energy")}
          style={{ width: `${ratio * 100}%` }}
        />
      </span>
      <span className="tabular text-[12px] text-fg-secondary">{text}</span>
    </div>
  );
}

/** Compact in-game equipment window of what the character wears (icons, names on hover). */
export function WornGear({ equipment, cell = 46 }: { equipment: EquipmentView; cell?: number }) {
  const { t, i18n } = useTranslation();
  const bySlot = new Map(equipment.items.map((e) => [e.slot, e]));
  return (
    <figure className="shrink-0">
      <ul
        aria-label={t("character.visual.gear")}
        className="grid grid-cols-3 gap-1.5"
        style={{ gridTemplateColumns: `repeat(3, ${cell}px)` }}
      >
        {LOADOUT_ROWS.flat().map((slot, index) => {
          if (!slot) return <li key={`gap-${index}`} aria-hidden />;
          const worn = bySlot.get(slot);
          const slotName = t(`builds.slots.${slot}`);
          const name = worn
            ? worn.item
              ? itemName(worn.item, i18n.language)
              : t("character.visual.unknownItem")
            : t("builds.emptySlot");
          const label = worn?.value
            ? t("character.visual.gearSlotValue", {
                slot: slotName,
                item: name,
                value: formatNumber(worn.value, i18n.language) ?? "",
              })
            : t("character.visual.gearSlot", { slot: slotName, item: name });
          return (
            <li
              key={slot}
              title={label}
              style={{ width: cell, height: cell }}
              className={cn(
                "flex items-center justify-center rounded-control border",
                worn ? "border-line-subtle bg-surface-raised/70" : "border-dashed border-line/70",
              )}
            >
              <span className="sr-only">{label}</span>
              {worn?.item && (
                <ItemIcon itemId={worn.item.itemId} quality={worn.quality ?? 1} size={cell - 4} />
              )}
              {worn && !worn.item && (
                <span aria-hidden className="text-[11px] text-fg-muted">
                  ?
                </span>
              )}
            </li>
          );
        })}
      </ul>
      <figcaption className="mt-2 max-w-[160px] text-[11.5px] leading-snug text-fg-muted">
        {t("character.visual.gearSeen", {
          age: formatAge(equipment.observedAt, i18n.language) ?? "",
        })}
        {equipment.knownValue > 0 && (
          <span className="mt-0.5 block text-fg-secondary">
            {t("character.visual.gearValue", {
              value: formatNumber(equipment.knownValue, i18n.language) ?? "",
            })}
          </span>
        )}
      </figcaption>
    </figure>
  );
}
