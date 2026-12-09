import type {
  Build,
  BuildContent,
  BuildCost,
  BuildInput,
  BuildSlot,
  BuildSlotInput,
  CatalogItem,
  EquipmentSlot,
  EquipmentView,
  GroupSize,
} from "@/core/contracts";
import { EQUIPMENT_SLOTS } from "@/core/contracts";

/**
 * In-game equipment window, row by row:
 * bag · head · cape / weapon · armour · off-hand / potion · shoes · food / – · mount · –
 */
export const LOADOUT_ROWS: (EquipmentSlot | null)[][] = [
  ["bag", "head", "cape"],
  ["main_hand", "armor", "off_hand"],
  ["potion", "shoes", "food"],
  [null, "mount", null],
];

export const NAME_MAX = 80;
export const NOTES_MAX = 2000;
export const TAG_MAX = 24;
export const TAGS_MAX = 8;

/** Lower-case, accent-free text for matching (same folding as the Rust search). */
export function fold(text: string): string {
  return text
    .normalize("NFD")
    .replace(/\p{Diacritic}/gu, "")
    .toLowerCase();
}

/** Comma-separated tags: trimmed, blanks dropped, duplicates removed accent/case-insensitively. */
export function parseTags(raw: string): string[] {
  const seen = new Set<string>();
  const tags: string[] = [];
  for (const part of raw.split(",")) {
    const tag = part.trim();
    if (!tag || seen.has(fold(tag))) continue;
    seen.add(fold(tag));
    tags.push(tag);
  }
  return tags;
}

export interface BuildFilters {
  text: string;
  content: BuildContent | null;
  groupSize: GroupSize | null;
  favoritesOnly: boolean;
}

export function filterBuilds(builds: Build[], f: BuildFilters): Build[] {
  const words = fold(f.text).split(/\s+/).filter(Boolean);
  return builds.filter((b) => {
    if (f.favoritesOnly && !b.favorite) return false;
    if (f.content && b.content !== f.content) return false;
    if (f.groupSize && b.groupSize !== f.groupSize) return false;
    const haystack = fold([b.name, ...b.tags].join(" "));
    return words.every((w) => haystack.includes(w));
  });
}

/** True when the weapon in the build takes both hands (known from the catalogue only). */
export function isTwoHanded(slots: { slot: EquipmentSlot; item?: CatalogItem | null }[]): boolean {
  return slots.some((s) => s.slot === "main_hand" && s.item?.twoHanded === true);
}

/** Slot being edited: the chosen catalogue entry (when known) and its quality. */
export interface DraftSlot {
  slot: EquipmentSlot;
  itemId: string;
  quality: number;
  item: CatalogItem | null;
}

export type DraftSlots = Partial<Record<EquipmentSlot, DraftSlot>>;

export function draftFromBuild(build: Build | null): DraftSlots {
  const out: DraftSlots = {};
  for (const s of build?.slots ?? []) {
    out[s.slot] = { slot: s.slot, itemId: s.itemId, quality: s.quality, item: s.item ?? null };
  }
  return out;
}

/** Placing a two-handed weapon empties the off-hand, as in game. */
export function placeItem(
  draft: DraftSlots,
  slot: EquipmentSlot,
  item: CatalogItem,
  quality: number,
): DraftSlots {
  const next: DraftSlots = { ...draft, [slot]: { slot, itemId: item.itemId, quality, item } };
  if (slot === "main_hand" && item.twoHanded) delete next.off_hand;
  return next;
}

export function slotInputs(draft: DraftSlots): BuildSlotInput[] {
  return EQUIPMENT_SLOTS.flatMap((slot) => {
    const s = draft[slot];
    return s ? [{ slot, itemId: s.itemId, quality: s.quality }] : [];
  });
}

export interface BuildFormValues {
  name: string;
  content: BuildContent;
  groupSize: GroupSize | "";
  tags: string;
  notes: string;
}

export type BuildFieldError =
  | { key: "required" }
  | { key: "tooLong"; max: number }
  | {
      key: "tooManyTags";
    }
  | { key: "tagTooLong" };

export type BuildFormErrors = Partial<Record<"name" | "tags" | "notes", BuildFieldError>>;

export function initialBuildValues(build: Build | null): BuildFormValues {
  return {
    name: build?.name ?? "",
    content: build?.content ?? "pve",
    groupSize: build?.groupSize ?? "",
    tags: build?.tags.join(", ") ?? "",
    notes: build?.notes ?? "",
  };
}

export function validateBuild(
  values: BuildFormValues,
  draft: DraftSlots,
): { errors: BuildFormErrors; input: BuildInput | null } {
  const errors: BuildFormErrors = {};
  const name = values.name.trim();
  if (!name) errors.name = { key: "required" };
  else if ([...name].length > NAME_MAX) errors.name = { key: "tooLong", max: NAME_MAX };

  const tags = parseTags(values.tags);
  if (tags.length > TAGS_MAX) errors.tags = { key: "tooManyTags" };
  else if (tags.some((t) => [...t].length > TAG_MAX)) errors.tags = { key: "tagTooLong" };

  const notes = values.notes.trim();
  if ([...notes].length > NOTES_MAX) errors.notes = { key: "tooLong", max: NOTES_MAX };

  if (Object.keys(errors).length > 0) return { errors, input: null };
  return {
    errors,
    input: {
      name,
      content: values.content,
      groupSize: values.groupSize === "" ? null : values.groupSize,
      notes: notes === "" ? null : notes,
      tags,
      slots: slotInputs(draft),
    },
  };
}

export function slotOf(build: Build, slot: EquipmentSlot): BuildSlot | null {
  return build.slots.find((s) => s.slot === slot) ?? null;
}

/** Difference of item power for one slot, `null` unless both sides are known. */
export function itemPowerDelta(a: BuildSlot | null, b: BuildSlot | null): number | null {
  const left = a?.item?.itemPower ?? null;
  const right = b?.item?.itemPower ?? null;
  return left === null || right === null ? null : right - left;
}

/** A total is only comparable when no price is missing. */
export function completeTotal(cost: BuildCost | undefined): number | null {
  if (!cost || cost.missing > 0 || cost.lines.length === 0) return null;
  return cost.knownTotal;
}

/**
 * Build slots from the gear worn in game. Items the catalogue does not know are left out
 * (they could not be priced or shown); an unknown quality reads as normal.
 */
export function draftFromEquipment(equipment: EquipmentView): DraftSlots {
  const out: DraftSlots = {};
  for (const worn of equipment.items) {
    if (!worn.item) continue;
    out[worn.slot] = {
      slot: worn.slot,
      itemId: worn.item.itemId,
      quality: worn.quality ?? 1,
      item: worn.item,
    };
  }
  return out;
}

/**
 * Whether a saved build is the gear worn: same item in every slot (empty where empty), and the
 * same quality wherever the game said which.
 */
export function wearsBuild(build: Build, equipment: EquipmentView): boolean {
  const worn = new Map(equipment.items.filter((w) => w.item).map((w) => [w.slot, w]));
  return EQUIPMENT_SLOTS.every((slot) => {
    const saved = build.slots.find((s) => s.slot === slot);
    const now = worn.get(slot);
    if (!saved || !now?.item) return !saved && !now?.item;
    return (
      saved.itemId === now.item.itemId && (now.quality === null || saved.quality === now.quality)
    );
  });
}
