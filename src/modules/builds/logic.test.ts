import { describe, expect, it } from "vitest";
import type { Build, CatalogItem, EquipmentView } from "@/core/contracts";
import {
  draftFromEquipment,
  wearsBuild,
  completeTotal,
  draftFromBuild,
  filterBuilds,
  initialBuildValues,
  itemPowerDelta,
  LOADOUT_ROWS,
  parseTags,
  placeItem,
  validateBuild,
} from "./logic";
import { EQUIPMENT_SLOTS } from "@/core/contracts";

const item = (itemId: string, overrides: Partial<CatalogItem> = {}): CatalogItem => ({
  itemId,
  baseId: itemId,
  tier: 4,
  enchantment: 0,
  nameEn: null,
  nameFr: null,
  slot: "main_hand",
  twoHanded: false,
  itemPower: 700,
  gameIndex: null,
  ...overrides,
});

const build = (overrides: Partial<Build>): Build => ({
  id: "b",
  name: "Arc",
  content: "pve",
  groupSize: null,
  notes: null,
  favorite: false,
  tags: [],
  slots: [],
  createdAt: "",
  updatedAt: "",
  ...overrides,
});

describe("builds logic", () => {
  it("lays out every slot exactly once", () => {
    const placed = LOADOUT_ROWS.flat().filter((s) => s !== null);
    expect([...placed].sort()).toEqual([...EQUIPMENT_SLOTS].sort());
  });

  it("parses tags without blanks or accent/case duplicates", () => {
    expect(parseTags(" Débutant, debutant ,, Corrompu ")).toEqual(["Débutant", "Corrompu"]);
    expect(parseTags("")).toEqual([]);
  });

  it("filters by text (name or tag, accents ignored), content, group and favourites", () => {
    const list = [
      build({ id: "1", name: "Épée solo", tags: ["Corrompu"], favorite: true }),
      build({ id: "2", name: "Arc ZvZ", content: "pvp", groupSize: "zvz" }),
    ];
    const base = { text: "", content: null, groupSize: null, favoritesOnly: false };
    expect(filterBuilds(list, { ...base, text: "epee" }).map((b) => b.id)).toEqual(["1"]);
    expect(filterBuilds(list, { ...base, text: "corrompu" }).map((b) => b.id)).toEqual(["1"]);
    expect(filterBuilds(list, { ...base, content: "pvp" }).map((b) => b.id)).toEqual(["2"]);
    expect(filterBuilds(list, { ...base, groupSize: "zvz" }).map((b) => b.id)).toEqual(["2"]);
    expect(filterBuilds(list, { ...base, favoritesOnly: true }).map((b) => b.id)).toEqual(["1"]);
  });

  it("a two-handed weapon empties the off-hand", () => {
    let draft = placeItem({}, "off_hand", item("T4_OFF_SHIELD", { slot: "off_hand" }), 1);
    draft = placeItem(draft, "main_hand", item("T4_MAIN_SWORD"), 1);
    expect(draft.off_hand).toBeDefined();
    draft = placeItem(draft, "main_hand", item("T4_2H_BOW", { twoHanded: true }), 2);
    expect(draft.off_hand).toBeUndefined();
    expect(draft.main_hand?.quality).toBe(2);
  });

  it("validates the form and builds the input in slot order", () => {
    const draft = placeItem(
      placeItem({}, "head", item("T4_HEAD", { slot: "head" }), 1),
      "main_hand",
      item("T4_2H_BOW"),
      3,
    );
    const ok = validateBuild(
      { ...initialBuildValues(null), name: "  Arc  ", tags: "a, b", notes: " " },
      draft,
    );
    expect(ok.input).toEqual({
      name: "Arc",
      content: "pve",
      groupSize: null,
      notes: null,
      tags: ["a", "b"],
      slots: [
        { slot: "main_hand", itemId: "T4_2H_BOW", quality: 3 },
        { slot: "head", itemId: "T4_HEAD", quality: 1 },
      ],
    });

    expect(validateBuild(initialBuildValues(null), {}).errors.name).toEqual({ key: "required" });
    const tooMany = validateBuild(
      { ...initialBuildValues(null), name: "x", tags: "1,2,3,4,5,6,7,8,9" },
      {},
    );
    expect(tooMany.errors.tags).toEqual({ key: "tooManyTags" });
  });

  it("round-trips an existing build into the editor", () => {
    const b = build({ slots: [{ slot: "cape", itemId: "T4_CAPE", quality: 2 }] });
    expect(draftFromBuild(b).cape).toEqual({
      slot: "cape",
      itemId: "T4_CAPE",
      quality: 2,
      item: null,
    });
  });

  it("compares item power and totals only when known", () => {
    const a = { slot: "main_hand" as const, itemId: "A", quality: 1, item: item("A") };
    const b = {
      slot: "main_hand" as const,
      itemId: "B",
      quality: 1,
      item: item("B", { itemPower: 900 }),
    };
    expect(itemPowerDelta(a, b)).toBe(200);
    expect(itemPowerDelta(a, null)).toBeNull();
    const cost = {
      buildId: "b",
      region: "europe" as const,
      lines: [],
      knownTotal: 0,
      missing: 0,
      oldestObservedAt: null,
      retrievedAt: null,
    };
    expect(completeTotal(cost)).toBeNull();
    expect(
      completeTotal({
        ...cost,
        lines: [
          {
            slot: "head",
            itemId: "x",
            quality: 1,
            unitPrice: 5,
            location: "caerleon",
            offerQuality: 1,
            observedAt: null,
          },
        ],
        knownTotal: 5,
      }),
    ).toBe(5);
    expect(completeTotal({ ...cost, missing: 1, knownTotal: 5 })).toBeNull();
  });
});

describe("build from the gear worn in game", () => {
  const bag = item("T4_BAG", { slot: "bag" });
  const ox = item("T6_MOUNT_OX", { slot: "mount" });
  const equipment: EquipmentView = {
    observedAt: "2026-12-09T17:00:00.000Z",
    knownValue: 0,
    unknownItems: 0,
    items: [
      { slot: "bag", gameIndex: 1, item: bag, quality: 3, value: null },
      { slot: "mount", gameIndex: 2, item: ox, quality: null, value: null },
      { slot: "cape", gameIndex: 3, item: null, quality: 1, value: null },
    ],
  };
  const build = (slots: Build["slots"]): Build => ({
    id: "b",
    name: "B",
    content: "pve",
    groupSize: null,
    notes: null,
    favorite: false,
    tags: [],
    slots,
    createdAt: "",
    updatedAt: "",
  });

  it("drafts the worn items, unknown quality as normal, unknown items left out", () => {
    const draft = draftFromEquipment(equipment);
    expect(Object.keys(draft).sort()).toEqual(["bag", "mount"]);
    expect(draft.bag?.quality).toBe(3);
    expect(draft.mount?.quality).toBe(1);
  });

  it("recognises a saved build that is exactly the gear worn", () => {
    const same = build([
      { slot: "bag", itemId: "T4_BAG", quality: 3 },
      { slot: "mount", itemId: "T6_MOUNT_OX", quality: 4 },
    ]);
    expect(wearsBuild(same, equipment)).toBe(true);
    const otherQuality = build([
      { slot: "bag", itemId: "T4_BAG", quality: 2 },
      { slot: "mount", itemId: "T6_MOUNT_OX", quality: 1 },
    ]);
    expect(wearsBuild(otherQuality, equipment)).toBe(false);
    const extraSlot = build([...same.slots, { slot: "head", itemId: "T4_HEAD", quality: 1 }]);
    expect(wearsBuild(extraSlot, equipment)).toBe(false);
  });
});
