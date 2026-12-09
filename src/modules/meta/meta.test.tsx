import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { CatalogItem, MetaBuild, MetaGuide } from "@/core/contracts";
import { equipmentCatalog, installFakeBackend } from "@/test/fakeBackend";
import { renderApp } from "@/test/render";
import { draftFromMeta, filterGuides, isMetaStart, isStale } from "./logic";

const catalog = equipmentCatalog();
const find = (id: string): CatalogItem => catalog.find((i) => i.itemId === id)!;
const sword = find("T4_MAIN_SWORD");
const helmet = find("T4_HEAD_PLATE_SET1");
const potion = find("T4_POTION_HEAL");

function swordBuild(overrides: Partial<MetaBuild> = {}): MetaBuild {
  return {
    key: "MAIN_SWORD",
    items: [
      { slot: "main_hand", itemId: "T4_MAIN_SWORD", item: sword },
      { slot: "head", itemId: "T4_HEAD_PLATE_SET1", item: helmet },
    ],
    wins: 30,
    losses: 10,
    winRate: 0.75,
    score: 0.6,
    averageItemPower: 1240.4,
    lastSeenAt: new Date(Date.now() - 3_600_000).toISOString(),
    variants: 3,
    ...overrides,
  };
}

function guide(overrides: Partial<MetaGuide> = {}): MetaGuide {
  return {
    pageId: 1,
    title: "Broadsword Dungeon PvE Build",
    url: "https://metabattle.com/albion/Broadsword_Dungeon_PvE_Build",
    kind: "pve",
    activities: ["dungeon"],
    roles: ["melee"],
    slots: [
      {
        slot: "main_hand",
        item: { name: "Adept's Broadsword", itemId: "T4_MAIN_SWORD", item: sword },
        alternatives: [],
        skills: ["Heroic Strike"],
      },
    ],
    updatedAt: new Date(Date.now() - 10 * 86_400_000).toISOString(),
    ...overrides,
  };
}

describe("meta logic", () => {
  it("keeps only catalogue items and adds free consumables", () => {
    const draft = draftFromMeta(
      [
        { slot: "main_hand", itemId: "T4_MAIN_SWORD", item: sword },
        { slot: "armor", itemId: "T4_UNKNOWN", item: null },
      ],
      [
        { slot: "potion", choice: { itemId: "T4_POTION_HEAL", item: potion, count: 3 } },
        { slot: "food", choice: undefined },
      ],
    );
    expect(Object.keys(draft).sort()).toEqual(["main_hand", "potion"]);
    expect(draft.main_hand).toMatchObject({ itemId: "T4_MAIN_SWORD", quality: 1 });
  });

  it("filters guides by kind, activity, role and words", () => {
    const pvp = guide({
      pageId: 2,
      title: "Hallowfall ZvZ PvP Build",
      kind: "pvp",
      activities: ["zvz"],
      roles: ["healer"],
      slots: [],
    });
    const all = [guide(), pvp];
    const base = { text: "", kind: null, activity: null, role: null };
    expect(filterGuides(all, { ...base, kind: "pvp" })).toEqual([pvp]);
    expect(filterGuides(all, { ...base, activity: "dungeon" })).toHaveLength(1);
    expect(filterGuides(all, { ...base, role: "healer" })).toEqual([pvp]);
    // French item name, accents ignored.
    expect(filterGuides(all, { ...base, text: "epee large" })).toHaveLength(1);
    expect(filterGuides(all, { ...base, text: "heroic" })).toHaveLength(1);
    expect(filterGuides(all, { ...base, text: "nothing" })).toHaveLength(0);
  });

  it("flags old guides and checks the editor state", () => {
    const now = Date.parse("2026-12-09T00:00:00Z");
    expect(isStale("2025-07-14T10:00:00Z", now)).toBe(true);
    expect(isStale("2026-11-01T00:00:00Z", now)).toBe(false);
    expect(isMetaStart({ metaStart: { name: "x", content: "pvp", draft: {} } })).toBe(true);
    expect(isMetaStart({ metaStart: { name: "x", content: "other", draft: {} } })).toBe(false);
    expect(isMetaStart(null)).toBe(false);
  });
});

describe("meta builds page", () => {
  it("collects kills from an empty start", async () => {
    const backend = installFakeBackend({ catalog, metaNewKills: 42 });
    const user = userEvent.setup();
    renderApp("/meta");

    expect(await screen.findByText("Aucun kill collecté pour ce serveur")).toBeInTheDocument();
    const [collect] = screen.getAllByRole("button", { name: "Collecter maintenant" });
    await user.click(collect!);
    expect(await screen.findByText("42 nouveaux kills analysés")).toBeInTheDocument();
    expect(backend.calls.find((c) => c.cmd === "collect_meta_pvp")?.args).toEqual({
      region: "europe",
    });
    expect(await screen.findByRole("switch", { name: "Collecte automatique" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
  });

  it("ranks builds, shows what goes with them and starts a build from one", async () => {
    const set = swordBuild({ key: "MAIN_SWORD||HEAD_PLATE_SET1|||", variants: 1 });
    const backend = installFakeBackend({
      catalog,
      metaPvp: {
        builds: [swordBuild()],
        killCount: 40,
        oldestAt: "2026-12-02T10:00:00.000Z",
        newestAt: "2026-12-09T10:00:00.000Z",
        lastCollectedAt: new Date().toISOString(),
        autoCollect: true,
      },
      metaDetail: {
        key: "MAIN_SWORD",
        sizes: [{ size: "solo", wins: 20, losses: 5 }],
        foods: [],
        potions: [{ itemId: "T4_POTION_HEAL", item: potion, count: 12 }],
        mounts: [],
        sets: [set],
      },
    });
    const user = userEvent.setup();
    renderApp("/meta");

    // The weapon is named above its icons (and again for screen readers in the icon strip).
    const [title] = await screen.findAllByText("Épée large de l'adepte");
    const row = title!.closest("ol > li") as HTMLElement;
    expect(within(row).getByText(/75\s?%/)).toBeInTheDocument();
    expect(within(row).getByText("1 240")).toBeInTheDocument();
    expect(within(row).getByText(/40 combats, 3 variantes/)).toBeInTheDocument();
    expect(screen.getByText(/40 kills analysés/)).toBeInTheDocument();

    await user.click(within(row).getByRole("button", { name: "Détails" }));
    expect(await screen.findByText("Potion de soin")).toBeInTheDocument();
    expect(screen.getByText("12 fois")).toBeInTheDocument();
    expect(screen.getByText("Builds les plus joués avec cette arme")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Créer un build" }));
    expect(await screen.findByLabelText("Nom")).toHaveValue("Épée large de l'adepte (méta)");
    await user.click(screen.getByRole("button", { name: "Créer" }));
    await screen.findByRole("heading", { level: 1, name: "Épée large de l'adepte (méta)" });
    expect(backend.calls.find((c) => c.cmd === "create_build")?.args).toMatchObject({
      input: {
        content: "pvp",
        slots: [
          { slot: "main_hand", itemId: "T4_MAIN_SWORD", quality: 1 },
          { slot: "head", itemId: "T4_HEAD_PLATE_SET1", quality: 1 },
          { slot: "potion", itemId: "T4_POTION_HEAL", quality: 1 },
        ],
      },
    });
  });

  it("searches and says when nothing matches", async () => {
    const backend = installFakeBackend({
      catalog,
      metaPvp: {
        builds: [swordBuild()],
        killCount: 40,
        oldestAt: null,
        newestAt: null,
        lastCollectedAt: null,
        autoCollect: false,
      },
    });
    const user = userEvent.setup();
    renderApp("/meta");
    await screen.findAllByText("Épée large de l'adepte");
    await user.type(screen.getByLabelText("Arme ou objet"), "arc");
    expect(await screen.findByText("Aucun build ne correspond")).toBeInTheDocument();
    const last = backend.calls.filter((c) => c.cmd === "get_meta_pvp").at(-1);
    expect(last?.args).toMatchObject({ query: { search: "arc", grouping: "weapon", days: 7 } });
  });

  it("downloads the guides, filters them and flags old ones", async () => {
    const old = guide({
      pageId: 3,
      title: "Old Healer Dungeon PvE Build",
      roles: ["healer"],
      updatedAt: "2024-05-01T00:00:00Z",
      slots: [
        {
          slot: "main_hand",
          item: { name: "Elder's Unknown Staff", itemId: null, item: null },
          alternatives: [],
          skills: [],
        },
      ],
    });
    const pvp = guide({
      pageId: 2,
      title: "Sword ZvZ PvP Build",
      kind: "pvp",
      activities: ["zvz"],
    });
    installFakeBackend({ catalog, remoteGuides: [guide(), old, pvp] });
    const user = userEvent.setup();
    renderApp("/meta");

    await user.click(await screen.findByRole("radio", { name: "Guides PvE et PvP" }));
    expect(await screen.findByText("Aucun guide récupéré")).toBeInTheDocument();
    const [refresh] = screen.getAllByRole("button", { name: "Mettre à jour les guides" });
    await user.click(refresh!);
    expect(await screen.findByText("Sword ZvZ PvP Build")).toBeInTheDocument();

    await user.click(screen.getByRole("radio", { name: "PvE" }));
    expect(screen.queryByText("Sword ZvZ PvP Build")).not.toBeInTheDocument();
    const card = screen.getByText("Old Healer Dungeon PvE Build").closest("li")!;
    expect(within(card).getByText("Ancien")).toBeInTheDocument();
    await user.click(within(card).getByRole("button", { name: "Voir l'équipement" }));
    expect(within(card).getByText("Absent du catalogue")).toBeInTheDocument();

    await user.selectOptions(screen.getByLabelText("Rôle"), "melee");
    expect(screen.queryByText("Old Healer Dungeon PvE Build")).not.toBeInTheDocument();
    expect(screen.getByText("Broadsword Dungeon PvE Build")).toBeInTheDocument();
  });
});
