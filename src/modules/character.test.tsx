import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  equipmentCatalog,
  installFakeBackend,
  makeBuild,
  makePrice,
  makeProfile,
  makeSettings,
  sampleCatalog,
} from "@/test/fakeBackend";
import { renderApp } from "@/test/render";

const recent = new Date(Date.now() - 2 * 3_600_000).toISOString();

describe("builds", () => {
  it("composes a build in the paperdoll and saves it", async () => {
    const backend = installFakeBackend({ catalog: equipmentCatalog() });
    const user = userEvent.setup();
    renderApp("/builds");

    expect(await screen.findByText("Aucun build pour l'instant")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Nouveau build" })[0]!);
    expect(
      await screen.findByRole("heading", { level: 1, name: "Nouveau build" }),
    ).toBeInTheDocument();

    // Weapon: the picker only lists main-hand items.
    await user.click(screen.getByRole("button", { name: "Choisir — Arme" }));
    const picker = await screen.findByRole("dialog", { name: "Choisir : Arme" });
    await user.type(within(picker).getByRole("searchbox", { name: "Rechercher un objet" }), "a");
    await user.type(within(picker).getByRole("searchbox", { name: "Rechercher un objet" }), "r");
    expect(await within(picker).findByRole("button", { name: /Arc du sage/ })).toBeInTheDocument();
    expect(
      within(picker).queryByRole("button", { name: /Sac de l'adepte/ }),
    ).not.toBeInTheDocument();
    await user.selectOptions(within(picker).getByLabelText("Qualité"), "3");
    await user.click(within(picker).getByRole("button", { name: /Arc du sage/ }));

    // A two-handed weapon blocks the off-hand, as in game.
    expect(await screen.findByText("Occupée par l'arme à deux mains")).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Choisir — Main gauche" })).not.toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Choisir — Tête" }));
    const headPicker = await screen.findByRole("dialog", { name: "Choisir : Tête" });
    await user.selectOptions(within(headPicker).getByLabelText("Tier"), "4");
    await user.click(await within(headPicker).findByRole("button", { name: /Casque de soldat/ }));

    await user.click(screen.getByRole("button", { name: "Créer" }));
    expect(await screen.findByText("Ce champ est obligatoire.")).toBeInTheDocument();
    await user.type(screen.getByLabelText("Nom"), "Arc corrompu");
    await user.type(screen.getByLabelText(/Tags/), "Corrompu, solo, corrompu");
    await user.selectOptions(screen.getByLabelText("Contenu"), "pvp");
    await user.click(screen.getByRole("button", { name: "Créer" }));

    expect(
      await screen.findByRole("heading", { level: 1, name: "Arc corrompu" }),
    ).toBeInTheDocument();
    expect(backend.calls.find((c) => c.cmd === "create_build")?.args).toEqual({
      input: {
        name: "Arc corrompu",
        content: "pvp",
        groupSize: null,
        notes: null,
        tags: ["Corrompu", "solo"],
        slots: [
          { slot: "main_hand", itemId: "T8_2H_BOW@3", quality: 3 },
          { slot: "head", itemId: "T4_HEAD_PLATE_SET1", quality: 1 },
        ],
      },
    });
  });

  it("estimates the cost on open and never hides a missing price", async () => {
    const build = makeBuild({
      name: "Arc corrompu",
      slots: [
        { slot: "main_hand", itemId: "T8_2H_BOW@3", quality: 1 },
        { slot: "head", itemId: "T4_HEAD_PLATE_SET1", quality: 1 },
      ],
    });
    const backend = installFakeBackend({
      catalog: equipmentCatalog(),
      builds: [build],
      remoteBuildPrices: {
        "T8_2H_BOW@3": [
          makePrice({ location: "lymhurst", sellPriceMin: 250_000, sellPriceMinAt: recent }),
          makePrice({ location: "black_market", sellPriceMin: 1_000, sellPriceMinAt: recent }),
        ],
      },
    });
    renderApp(`/builds/${build.id}`);

    expect(
      await screen.findByRole("heading", { level: 1, name: "Arc corrompu" }),
    ).toBeInTheDocument();
    // Shown as the total and on the weapon line.
    expect(await screen.findAllByText("250 000")).toHaveLength(2);
    expect(backend.calls.filter((c) => c.cmd === "refresh_build_cost")).toHaveLength(1);
    expect(screen.getByText("Total des prix connus")).toBeInTheDocument();
    expect(
      screen.getByText(/Aucun prix connu pour 1 objet : le total est incomplet/),
    ).toBeInTheDocument();
    expect(screen.getByText("Aucun prix")).toBeInTheDocument();
    expect(screen.getByText("Lymhurst, qualité Normale")).toBeInTheDocument();
    // The Black Market offer is not a purchase price.
    expect(screen.queryByText(/^1 000$/)).not.toBeInTheDocument();
  });

  it("stars, duplicates and deletes builds from the list", async () => {
    const build = makeBuild();
    const backend = installFakeBackend({ catalog: equipmentCatalog(), builds: [build] });
    const user = userEvent.setup();
    renderApp("/builds");

    await user.click(
      await screen.findByRole("button", { name: "Ajouter aux favoris — Épée bouclier" }),
    );
    await waitFor(() => expect(backend.builds[0]?.favorite).toBe(true));
    expect(
      await screen.findByRole("button", { name: "Retirer des favoris — Épée bouclier" }),
    ).toHaveAttribute("aria-pressed", "true");

    await user.click(screen.getByRole("button", { name: "Plus d'actions — Épée bouclier" }));
    await user.click(await screen.findByRole("menuitem", { name: "Dupliquer" }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Épée bouclier (copie)" }),
    ).toBeInTheDocument();
    expect(backend.builds).toHaveLength(2);

    await user.click(
      screen.getByRole("button", { name: "Plus d'actions — Épée bouclier (copie)" }),
    );
    await user.click(await screen.findByRole("menuitem", { name: "Supprimer" }));
    const confirm = await screen.findByRole("dialog", { name: "Supprimer ce build ?" });
    await user.click(within(confirm).getByRole("button", { name: "Supprimer" }));
    expect(await screen.findByText("1 build")).toBeInTheDocument();
    expect(backend.builds.map((b) => b.name)).toEqual(["Épée bouclier"]);
  });

  it("compares two builds slot by slot", async () => {
    const sword = makeBuild({ name: "Épée bouclier" });
    const bow = makeBuild({
      name: "Arc",
      slots: [{ slot: "main_hand", itemId: "T8_2H_BOW@3", quality: 1 }],
    });
    installFakeBackend({ catalog: equipmentCatalog(), builds: [sword, bow] });
    renderApp(`/builds/compare?a=${sword.id}&b=${bow.id}`);

    const weaponRow = await screen.findByRole("row", { name: /^Arme/ });
    expect(within(weaponRow).getByText("+700")).toBeInTheDocument();
    const offHandRow = screen.getByRole("row", { name: /^Main gauche/ });
    expect(within(offHandRow).getByText("Vide")).toBeInTheDocument();
  });

  it("asks to update a catalogue that predates equipment slots", async () => {
    installFakeBackend({
      catalog: sampleCatalog().map((i) => ({ ...i, slot: null, itemPower: null })),
      catalogImportedAt: "2026-12-08T10:00:00.000Z",
    });
    const user = userEvent.setup();
    renderApp("/builds");
    expect(await screen.findByText("Mettez à jour le catalogue")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Mettre à jour le catalogue" }));
    await waitFor(() =>
      expect(screen.queryByText("Mettez à jour le catalogue")).not.toBeInTheDocument(),
    );
  });
});

describe("progression", () => {
  it("creates a tracker, records levels and keeps the history", async () => {
    const profile = makeProfile({ characterName: "Basilus" });
    const backend = installFakeBackend({
      profiles: [profile],
      settings: makeSettings({ activeProfileId: profile.id }),
    });
    const user = userEvent.setup();
    renderApp("/progression");

    expect(await screen.findByText("Aucun suivi pour l'instant")).toBeInTheDocument();
    await user.click(screen.getAllByRole("button", { name: "Nouveau suivi" })[0]!);
    const dialog = await screen.findByRole("dialog", { name: "Nouveau suivi" });
    await user.type(within(dialog).getByLabelText("Nom"), "Arc long");
    await user.type(within(dialog).getByLabelText(/Niveau visé/), "100");
    await user.type(within(dialog).getByLabelText(/Niveau actuel/), "121");
    await user.click(within(dialog).getByRole("button", { name: "Créer" }));
    expect(within(dialog).getByText("Saisissez un niveau entre 0 et 120.")).toBeInTheDocument();
    await user.clear(within(dialog).getByLabelText(/Niveau actuel/));
    await user.type(within(dialog).getByLabelText(/Niveau actuel/), "35");
    await user.click(within(dialog).getByRole("button", { name: "Créer" }));

    expect(await screen.findByRole("heading", { name: "Arc long" })).toBeInTheDocument();
    expect(screen.getByText("Objectif 100")).toBeInTheDocument();
    expect(screen.getByText("Encore 65 niveaux")).toBeInTheDocument();
    const created = backend.calls.find((c) => c.cmd === "create_progression_track")?.args as {
      input: { initial: { level: number } | null };
    };
    expect(created.input.initial?.level).toBe(35);

    await user.click(screen.getByRole("button", { name: "Noter un niveau" }));
    const entry = await screen.findByRole("dialog", { name: "Noter un niveau" });
    const level = within(entry).getByLabelText("Niveau");
    expect(level).toHaveValue("35");
    await user.clear(level);
    await user.type(level, "40");
    await user.click(within(entry).getByRole("button", { name: "Enregistrer" }));

    expect(await screen.findByText("Encore 60 niveaux")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Voir l'historique" }));
    expect(screen.getByText("Niveau 40")).toBeInTheDocument();
    expect(screen.getByText("Niveau 35")).toBeInTheDocument();
    expect(backend.tracks[0]?.entries).toHaveLength(2);
  });

  it("asks for a profile first", async () => {
    installFakeBackend();
    renderApp("/progression");
    expect(await screen.findByText("Aucun profil actif")).toBeInTheDocument();
  });
});
