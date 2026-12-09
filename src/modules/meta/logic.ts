import type {
  CatalogItem,
  GroupSize,
  EquipmentSlot,
  GuideKind,
  MetaChoice,
  MetaGuide,
  MetaItem,
} from "@/core/contracts";
import { fold, type DraftSlots } from "@/modules/builds/logic";

/** A guide not edited for this long may predate the last balance patches. */
export const STALE_DAYS = 180;
const DAY_MS = 86_400_000;

export const PERIODS = [1, 7, 30] as const;
export type Period = (typeof PERIODS)[number];
export const MIN_GAMES = [5, 10, 25, 50] as const;

export function isStale(updatedAt: string, now: number = Date.now()): boolean {
  const at = Date.parse(updatedAt);
  return !Number.isNaN(at) && now - at > STALE_DAYS * DAY_MS;
}

/** "64 %" style ratio, rounded to the unit. */
export function percent(rate: number, locale: string): string {
  return new Intl.NumberFormat(locale, { style: "percent", maximumFractionDigits: 0 }).format(rate);
}

interface Slotted {
  slot: EquipmentSlot;
  itemId: string;
  item: CatalogItem | null;
}

/**
 * Build slots from a meta build: items the catalogue does not know are left out (they could
 * not be priced or shown). Consumables and mount are added when given and their slot is free.
 */
export function draftFromMeta(
  items: Slotted[],
  extras: { slot: EquipmentSlot; choice: MetaChoice | undefined }[] = [],
): DraftSlots {
  const out: DraftSlots = {};
  for (const { slot, itemId, item } of items) {
    if (!item || out[slot]) continue;
    out[slot] = { slot, itemId, quality: 1, item };
  }
  for (const { slot, choice } of extras) {
    if (!choice?.item || out[slot]) continue;
    out[slot] = { slot, itemId: choice.itemId, quality: 1, item: choice.item };
  }
  return out;
}

/** The recommended item of every slot of a guide, in a meta build's shape. */
export function guideItems(guide: MetaGuide): MetaItem[] {
  return guide.slots.map((s) => ({
    slot: s.slot,
    itemId: s.item.itemId ?? s.item.name,
    item: s.item.item,
  }));
}

export interface GuideFilters {
  text: string;
  kind: GuideKind | null;
  activity: string | null;
  role: string | null;
}

/** Every word must appear in the title or in an item name (French or English). */
export function filterGuides(guides: MetaGuide[], f: GuideFilters): MetaGuide[] {
  const words = fold(f.text).split(/\s+/).filter(Boolean);
  return guides.filter((g) => {
    if (f.kind && g.kind !== f.kind) return false;
    if (f.activity && !g.activities.includes(f.activity)) return false;
    if (f.role && !g.roles.includes(f.role)) return false;
    if (words.length === 0) return true;
    const refs = g.slots.flatMap((s) => [s.item, ...s.alternatives]);
    const haystack = fold(
      [
        g.title,
        ...refs.map((r) => r.name),
        ...refs.map((r) => r.item?.nameFr ?? ""),
        ...g.slots.flatMap((s) => s.skills),
      ].join("\n"),
    );
    return words.every((w) => haystack.includes(w));
  });
}

/** Router state that opens the build editor pre-filled. */
export interface MetaStart {
  name: string;
  content: "pve" | "pvp";
  groupSize?: GroupSize;
  draft: DraftSlots;
}

export function isMetaStart(value: unknown): value is { metaStart: MetaStart } {
  if (typeof value !== "object" || value === null || !("metaStart" in value)) return false;
  const start: unknown = value.metaStart;
  return (
    typeof start === "object" &&
    start !== null &&
    "name" in start &&
    typeof start.name === "string" &&
    "draft" in start &&
    typeof start.draft === "object" &&
    start.draft !== null &&
    "content" in start &&
    (start.content === "pve" || start.content === "pvp")
  );
}
