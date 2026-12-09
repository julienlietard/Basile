import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { ActivityGuide, MapZone } from "@/core/contracts";
import { installFakeBackend, makeBuild } from "@/test/fakeBackend";
import { renderApp } from "@/test/render";
import {
  STALE_DAYS,
  filterGuides,
  initialGuideValues,
  isGuideStart,
  localToday,
  parseBody,
  validateGuide,
  verification,
} from "./logic";

let seq = 0;
function guide(overrides: Partial<ActivityGuide> = {}): ActivityGuide {
  seq += 1;
  return {
    id: `g${seq}`,
    title: "Donjons solo T6",
    activity: "solo_dungeon",
    summary: null,
    body: null,
    checklist: [],
    tags: [],
    buildIds: [],
    zoneIds: [],
    source: null,
    verifiedOn: null,
    favorite: false,
    createdAt: "2026-12-01T10:00:00.000Z",
    updatedAt: "2026-12-01T10:00:00.000Z",
    ...overrides,
  };
}

/** A calendar date `days` before today (local). */
function daysAgo(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() - days);
  return localToday(d);
}

const marsh: MapZone = {
  zoneId: "0342",
  name: "Wetgrave Marsh",
  pvp: "black",
  region: "outlands",
  tier: 7,
  biome: "swamp",
  x: 175,
  y: 130,
  dungeons: 0,
};

describe("guide logic", () => {
  it("tells how long ago a guide was checked", () => {
    const now = new Date(2026, 11, 9, 12);
    expect(verification(null, now)).toEqual({ state: "never" });
    expect(verification("2026-12-09", now)).toEqual({ state: "fresh", days: 0 });
    expect(verification("2026-11-30", now)).toEqual({ state: "fresh", days: 9 });
    expect(verification("2026-08-01", now)).toEqual({ state: "stale", days: 130 });
    expect(130).toBeGreaterThan(STALE_DAYS);
  });

  it("filters by activity, favourites, checks and words without accents", () => {
    const now = new Date(2026, 11, 9, 12);
    const a = guide({ title: "Récolte de peaux", activity: "gathering", verifiedOn: "2026-12-01" });
    const b = guide({ title: "Portails", activity: "hellgate", favorite: true, tags: ["2v2"] });
    const c = guide({ title: "Brumes", activity: "mists", checklist: ["Réparer l'équipement"] });
    const all = [a, b, c];
    const base = { text: "", activity: null, favoritesOnly: false, toCheckOnly: false };
    expect(filterGuides(all, { ...base, text: "recolte" }, now)).toEqual([a]);
    expect(filterGuides(all, { ...base, text: "2V2" }, now)).toEqual([b]);
    expect(filterGuides(all, { ...base, text: "equipement" }, now)).toEqual([c]);
    expect(filterGuides(all, { ...base, activity: "hellgate" }, now)).toEqual([b]);
    expect(filterGuides(all, { ...base, favoritesOnly: true }, now)).toEqual([b]);
    expect(filterGuides(all, { ...base, toCheckOnly: true }, now)).toEqual([b, c]);
  });

  it("reads headings, bullets, numbered steps and paragraphs", () => {
    expect(
      parseBody(
        "# Préparation\n- Nourriture\n- Potion\n  de soin\n\nEntrer seul.\nSans monture.\n## Déroulé\n1. Tuer le boss\n2) Sortir",
      ),
    ).toEqual([
      { kind: "heading", text: "Préparation" },
      { kind: "bullets", items: ["Nourriture", "Potion de soin"] },
      { kind: "paragraph", text: "Entrer seul.\nSans monture." },
      { kind: "heading", text: "Déroulé" },
      { kind: "steps", items: ["Tuer le boss", "Sortir"] },
    ]);
    expect(parseBody(null)).toEqual([]);
    // A blank line ends a list.
    expect(parseBody("- a\n\n- b")).toEqual([
      { kind: "bullets", items: ["a"] },
      { kind: "bullets", items: ["b"] },
    ]);
  });

  it("validates the form like the backend", () => {
    const now = new Date(2026, 11, 9, 12);
    const values = { ...initialGuideValues(null, "mists"), title: "  Brumes  " };
    const ok = validateGuide(
      { ...values, checklist: " Réparer \n\nNourriture", tags: "solo, Solo, T6" },
      now,
    );
    expect(ok.input).toMatchObject({
      title: "Brumes",
      activity: "mists",
      summary: null,
      checklist: ["Réparer", "Nourriture"],
      tags: ["solo", "T6"],
      verifiedOn: null,
    });
    expect(validateGuide({ ...values, title: " " }, now).errors.title).toEqual({
      key: "required",
    });
    expect(validateGuide({ ...values, verifiedOn: "2026-12-10" }, now).errors.verifiedOn).toEqual({
      key: "futureDate",
    });
    expect(validateGuide({ ...values, verifiedOn: "2026-02-30" }, now).errors.verifiedOn).toEqual({
      key: "invalidDate",
    });
    const many = Array.from({ length: 41 }, (_, i) => `étape ${i}`).join("\n");
    expect(validateGuide({ ...values, checklist: many }, now).errors.checklist?.key).toBe(
      "tooManySteps",
    );
  });

  it("recognises a starting point passed in the navigation", () => {
    expect(isGuideStart({ guideStart: { zoneIds: ["0342"] } })).toBe(true);
    expect(isGuideStart({ guideStart: { activity: "dance" } })).toBe(false);
    expect(isGuideStart({ guideStart: { buildIds: [3] } })).toBe(false);
    expect(isGuideStart(null)).toBe(false);
  });
});

describe("guides pages", () => {
  it("writes a guide, shows it formatted, ticks its checklist and records a check", async () => {
    const backend = installFakeBackend();
    const user = userEvent.setup();
    renderApp("/activities");

    expect(await screen.findByText("Aucun guide pour l'instant")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: /Nouveau guide/ })[0]!);
    await user.type(await screen.findByLabelText("Titre"), "Portails infernaux 2v2");
    await user.selectOptions(screen.getByLabelText("Activité"), "hellgate");
    await user.click(screen.getByRole("button", { name: /Insérer un plan type/ }));
    expect((screen.getByLabelText(/^Texte/) as HTMLTextAreaElement).value).toContain(
      "# Préparation",
    );
    await user.type(screen.getByLabelText(/^Texte/), "- Aller à deux");
    await user.type(screen.getByLabelText(/^Avant de partir/), "Réparer{Enter}Nourriture");
    await user.click(screen.getByRole("button", { name: "Créer" }));

    expect(
      await screen.findByRole("heading", { level: 1, name: "Portails infernaux 2v2" }),
    ).toBeInTheDocument();
    expect(backend.guides[0]).toMatchObject({
      activity: "hellgate",
      checklist: ["Réparer", "Nourriture"],
      verifiedOn: null,
    });
    expect(screen.getByRole("heading", { level: 2, name: "Préparation" })).toBeInTheDocument();
    expect(screen.getByText("Aller à deux")).toBeInTheDocument();
    expect(screen.getByText(/Jamais vérifié en jeu/)).toBeInTheDocument();

    await user.click(screen.getByRole("checkbox", { name: "Réparer" }));
    expect(screen.getByText(/1 sur 2 cochés/)).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: /Tout décocher/ }));
    expect(screen.getByText(/0 sur 2 cochés/)).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Vérifié aujourd'hui/ }));
    await waitFor(() => expect(backend.guides[0]?.verifiedOn).toBe(localToday()));
    expect(await screen.findByText(/Vérifié en jeu aujourd'hui/)).toBeInTheDocument();
  });

  it("sorts guides by activity, flags old ones and searches", async () => {
    installFakeBackend({
      guides: [
        guide({ title: "Récolte de peaux T5", activity: "gathering", verifiedOn: daysAgo(3) }),
        guide({ title: "Brumes en solo", activity: "mists", verifiedOn: daysAgo(200) }),
        guide({ title: "Corrompus", activity: "corrupted", summary: "Invasions en tissu" }),
      ],
    });
    const user = userEvent.setup();
    renderApp("/activities");

    const list = await screen.findByRole("list", { name: "Guides" });
    expect(within(list).getAllByRole("listitem")).toHaveLength(3);
    expect(within(list).getByText("Vérifié il y a 3 jours")).toBeInTheDocument();
    expect(within(list).getByText("À revérifier")).toBeInTheDocument();
    expect(within(list).getByText("Jamais vérifié")).toBeInTheDocument();

    const shelves = screen.getByRole("navigation", { name: "Activités" });
    await user.click(within(shelves).getByRole("button", { name: /^Récolte/ }));
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(within(list).getByText("Récolte de peaux T5")).toBeInTheDocument();

    await user.click(within(shelves).getByRole("button", { name: /^À revérifier/ }));
    expect(within(list).getAllByRole("listitem")).toHaveLength(2);

    await user.click(within(shelves).getByRole("button", { name: /^Tous les guides/ }));
    await user.type(screen.getByLabelText("Rechercher un guide"), "tissu");
    expect(within(list).getAllByRole("listitem")).toHaveLength(1);
    expect(within(list).getByText("Corrompus")).toBeInTheDocument();
  });

  it("links guides to zones and builds both ways", async () => {
    const build = makeBuild({ name: "Arc long" });
    const backend = installFakeBackend({
      builds: [build],
      world: { zones: [marsh], links: [], favorites: [], importedAt: "2026-12-09T10:00:00.000Z" },
    });
    const user = userEvent.setup();
    renderApp("/world");

    // From the zone: a new guide already linked to it.
    await user.type(await screen.findByLabelText(/Chercher une zone/), "wetgrave");
    await user.click(await screen.findByRole("button", { name: /Wetgrave Marsh/ }));
    await user.click(await screen.findByRole("button", { name: /Écrire un guide/ }));
    expect(await screen.findByRole("list", { name: "Zones choisies" })).toHaveTextContent(
      "Wetgrave Marsh",
    );
    await user.type(screen.getByLabelText("Titre"), "Peaux T7 au marais");
    await user.click(screen.getByRole("checkbox", { name: "Arc long" }));
    await user.click(screen.getByRole("button", { name: "Créer" }));

    await screen.findByRole("heading", { level: 1, name: "Peaux T7 au marais" });
    expect(backend.guides[0]).toMatchObject({ zoneIds: ["0342"], buildIds: [build.id] });

    // From the guide to the build, whose page lists the guide.
    await user.click(screen.getByRole("link", { name: /Arc long/ }));
    const guides = await screen.findByRole("region", { name: "Guides" });
    expect(within(guides).getByRole("link", { name: /Peaux T7 au marais/ })).toBeInTheDocument();
    await user.click(within(guides).getByRole("link", { name: /Peaux T7 au marais/ }));

    // From the guide to the zone, opened on the map.
    await user.click(await screen.findByRole("link", { name: /Wetgrave Marsh/ }));
    expect(
      await screen.findByRole("heading", { level: 2, name: "Wetgrave Marsh" }),
    ).toBeInTheDocument();
  });

  it("deletes a guide after confirmation", async () => {
    const backend = installFakeBackend({ guides: [guide({ id: "gone", title: "À supprimer" })] });
    const user = userEvent.setup();
    renderApp("/activities/gone");

    await user.click(await screen.findByRole("button", { name: /Supprimer — À supprimer/ }));
    const dialog = await screen.findByRole("dialog");
    await user.click(within(dialog).getByRole("button", { name: "Supprimer" }));
    expect(await screen.findByText("Aucun guide pour l'instant")).toBeInTheDocument();
    expect(backend.guides).toEqual([]);
  });
});
