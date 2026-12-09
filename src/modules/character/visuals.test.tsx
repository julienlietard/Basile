import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import { installFakeBackend, makeProfile, makeSettings, sampleCatalog } from "@/test/fakeBackend";
import { renderApp } from "@/test/render";
import { monogram, nameColor } from "./emblem";

const recent = new Date(Date.now() - 60_000).toISOString();

describe("character visuals", () => {
  it("draws a guild monogram with a stable colour", () => {
    expect(monogram("Les Obsidiens")).toBe("LO");
    expect(monogram("TSK")).toBe("TS");
    expect(monogram("  éclat_noir ")).toBe("ÉN");
    expect(nameColor("TSK")).toBe(nameColor("TSK"));
    expect(nameColor("TSK")).toMatch(/^var\(--bn-series-[1-8]\)$/);
  });

  it("shows health, energy and the equipment read from the game on the home page", async () => {
    const profile = makeProfile({ characterName: "Basilus", guildName: "Les Obsidiens" });
    const bag = sampleCatalog()[1]!;
    installFakeBackend({
      profiles: [profile],
      settings: makeSettings({ activeProfileId: profile.id }),
      gameOverview: {
        profileId: profile.id,
        character: {
          silver: 1,
          gold: null,
          fame: null,
          vitals: { health: 900, healthMax: 1200, energy: 120, energyMax: 120 },
          observedAt: recent,
        },
        equipment: {
          observedAt: recent,
          items: [
            { slot: "bag", gameIndex: 1, item: bag, quality: 2, value: 12_500 },
            { slot: "mount", gameIndex: 2, item: null, quality: null, value: null },
          ],
          knownValue: 12_500,
          unknownItems: 1,
        },
        banks: [],
        guildBanks: [],
        bankValue: 0,
        bankUnknownItems: 0,
      },
    });
    renderApp("/");

    const health = await screen.findByRole("meter", { name: "Points de vie" });
    expect(health.getAttribute("aria-valuetext")?.replace(/\s/gu, "")).toBe("900/1200");
    expect(screen.getByRole("meter", { name: "Énergie" })).toHaveAttribute("aria-valuenow", "120");

    const gear = screen.getByRole("list", { name: "Équipement porté" });
    expect(within(gear).getByText(/^Sac : Sac de l'adepte, 12\s500 silver$/u)).toBeInTheDocument();
    expect(screen.getByText(/^Valeur estimée : 12\s500$/u)).toBeInTheDocument();
    expect(within(gear).getByText(/Monture : Objet inconnu du catalogue/)).toBeInTheDocument();
    expect(within(gear).getByText(/Tête : /)).toBeInTheDocument();
    // The emblem never claims to be the official crest.
    expect(screen.getAllByTitle(/le jeu ne publie pas les blasons/).length).toBeGreaterThan(0);
  });

  it("shows no bars nor equipment before the game was seen", async () => {
    const profile = makeProfile({ characterName: "Basilus" });
    installFakeBackend({
      profiles: [profile],
      settings: makeSettings({ activeProfileId: profile.id }),
    });
    renderApp("/");
    expect(await screen.findByRole("heading", { name: "Basilus" })).toBeInTheDocument();
    expect(screen.queryByRole("meter")).not.toBeInTheDocument();
    expect(screen.queryByRole("list", { name: "Équipement porté" })).not.toBeInTheDocument();
  });
});
