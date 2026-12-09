import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { MapLink, MapZone, Route } from "@/core/contracts";
import { installFakeBackend } from "@/test/fakeBackend";
import { renderApp } from "@/test/render";
import { neighbours, project, routePairs, searchZones, viewBoxFor } from "./logic";

function zone(zoneId: string, name: string, overrides: Partial<MapZone> = {}): MapZone {
  return {
    zoneId,
    name,
    pvp: "safe",
    region: "royal",
    tier: 4,
    biome: "highland",
    x: 0,
    y: 0,
    dungeons: 0,
    ...overrides,
  };
}

const martlock = zone("3004", "Martlock", { pvp: "city", tier: null, x: -58, y: -280 });
const gutras = zone("2000", "Gutras Hill", { pvp: "yellow", x: -40, y: -260, dungeons: 2 });
const runnel = zone("2001", "Runnel Sink", { pvp: "red", tier: 6, x: -20, y: -250 });
const marsh = zone("0342", "Wetgrave Marsh", {
  pvp: "black",
  region: "outlands",
  tier: 7,
  biome: "swamp",
  x: 175,
  y: 130,
});
const zones = [martlock, gutras, runnel, marsh];
const links: MapLink[] = [
  { a: "2000", b: "3004", kind: "road" },
  { a: "2000", b: "2001", kind: "road" },
  { a: "0342", b: "3004", kind: "portal" },
];

describe("world logic", () => {
  it("frames a scope with north at the top", () => {
    expect(project({ x: 3, y: 10 })).toEqual({ x: 3, y: -10 });
    const box = viewBoxFor(zones, "royal", 10)!;
    expect(box).toEqual({ x: -68, y: 240, width: 58, height: 50 });
    expect(viewBoxFor([], "all")).toBeNull();
  });

  it("finds zones by name and lists neighbours", () => {
    expect(searchZones(zones, "marsh").map((z) => z.name)).toEqual(["Wetgrave Marsh"]);
    expect(searchZones(zones, "  ")).toEqual([]);
    // Names starting with the word come first.
    expect(searchZones(zones, "r").map((z) => z.name)[0]).toBe("Runnel Sink");
    expect(neighbours("3004", zones, links).map((n) => [n.zone.name, n.kind])).toEqual([
      ["Gutras Hill", "road"],
      ["Wetgrave Marsh", "portal"],
    ]);
    expect(routePairs(["a", "b", "c"])).toEqual([
      ["a", "b"],
      ["b", "c"],
    ]);
  });
});

describe("world page", () => {
  it("downloads the world data on first use", async () => {
    const backend = installFakeBackend({ remoteWorld: { zones, links } });
    const user = userEvent.setup();
    renderApp("/world");

    expect(await screen.findByText("Données du monde absentes")).toBeInTheDocument();
    const [download] = screen.getAllByRole("button", { name: "Télécharger les données du monde" });
    await user.click(download!);
    expect(await screen.findByText("4 zones importées")).toBeInTheDocument();
    expect(
      await screen.findByRole("img", { name: /Carte schématique de Continent royal : 3 zones/ }),
    ).toBeInTheDocument();
    expect(backend.calls.some((c) => c.cmd === "import_world")).toBe(true);
  });

  it("explores a zone, plans a safe route and keeps a favourite", async () => {
    const route: Route = {
      steps: [
        { zoneId: "3004", name: "Martlock", pvp: "city", tier: null, via: null },
        { zoneId: "2000", name: "Gutras Hill", pvp: "yellow", tier: 4, via: "road" },
        { zoneId: "2001", name: "Runnel Sink", pvp: "red", tier: 6, via: "road" },
      ],
      jumps: 2,
      redZones: 1,
      blackZones: 0,
    };
    const backend = installFakeBackend({
      world: { zones, links, favorites: [], importedAt: "2026-12-09T10:00:00.000Z" },
      routes: { "3004>2001>lethal": route },
    });
    const user = userEvent.setup();
    renderApp("/world");

    await user.type(await screen.findByLabelText("Chercher une zone"), "mart");
    await user.click(await screen.findByRole("button", { name: /Martlock/ }));
    expect(await screen.findByRole("heading", { name: "Martlock" })).toBeInTheDocument();
    const neighboursList = screen.getByText("Zones voisines").parentElement!;
    expect(within(neighboursList).getByText("portail")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Partir d'ici" }));

    await user.click(within(neighboursList).getByRole("button", { name: /Gutras Hill/ }));
    expect(await screen.findByText("2 entrées de donjon")).toBeInTheDocument();

    // Destination: Runnel Sink, through the search.
    const search = screen.getByLabelText("Chercher une zone");
    await user.type(search, "runnel");
    await user.click(
      await within(search.closest("section")!).findByRole("button", { name: /Runnel Sink/ }),
    );
    await user.click(screen.getByRole("button", { name: "Y aller" }));

    expect(
      await screen.findByText(/2 zones traversées, 1 rouge\(s\), 0 noire\(s\)/),
    ).toBeInTheDocument();
    expect(screen.getByText(/Pas d'autre chemin/)).toBeInTheDocument();
    expect(backend.calls.filter((c) => c.cmd === "plan_route").at(-1)?.args).toEqual({
      from: "3004",
      to: "2001",
      avoid: "lethal",
    });

    // Not connected when nothing avoided (no such route in the fake).
    await user.click(screen.getByRole("radio", { name: "Rien" }));
    expect(
      await screen.findByText("Ces deux zones ne sont pas reliées par la route."),
    ).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Ajouter aux favoris" }));
    expect(await screen.findByText("Favori enregistré")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Note"), "Peaux T6");
    await user.click(screen.getByRole("button", { name: "Enregistrer la note" }));
    const favorites = screen.getByText("Zones favorites").closest("section")!;
    expect(await within(favorites).findByText("Peaux T6")).toBeInTheDocument();
    expect(backend.calls.filter((c) => c.cmd === "save_zone_favorite").at(-1)?.args).toEqual({
      input: { zoneId: "2001", note: "Peaux T6" },
    });
  });
});
