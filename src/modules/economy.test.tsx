import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import {
  installFakeBackend,
  makePrice,
  makeProfile,
  makeSettings,
  sampleCatalog,
} from "@/test/fakeBackend";
import { renderApp } from "@/test/render";

const recent = new Date(Date.now() - 2 * 3_600_000).toISOString();

describe("market", () => {
  it("asks to download the catalogue, then searches by French name", async () => {
    const backend = installFakeBackend();
    const user = userEvent.setup();
    renderApp("/market");

    await user.click(await screen.findByRole("button", { name: "Télécharger le catalogue" }));
    expect(await screen.findByText("Catalogue téléchargé : 3 objets")).toBeInTheDocument();
    expect(backend.calls.filter((c) => c.cmd === "import_catalog")).toHaveLength(1);

    await user.type(screen.getByRole("searchbox", { name: "Rechercher un objet" }), "sac");
    const results = await screen.findByRole("list", { name: "Rechercher un objet" });
    // Enchantment variants are grouped under one base item.
    expect(within(results).getAllByRole("link")).toHaveLength(1);
    expect(within(results).getByRole("link", { name: /Sac de l'adepte/ })).toHaveAttribute(
      "href",
      "/market/T4_BAG",
    );
  });

  it("refreshes prices on open, shows unknown values and highlights the best cities", async () => {
    const backend = installFakeBackend({
      catalog: sampleCatalog(),
      catalogImportedAt: "2026-12-08T10:00:00.000Z",
      remotePrices: [
        makePrice({ location: "caerleon", sellPriceMin: 5200, sellPriceMinAt: recent }),
        makePrice({ location: "lymhurst", sellPriceMin: 4800, sellPriceMinAt: recent }),
        makePrice({
          location: "black_market",
          sellPriceMin: 100,
          sellPriceMinAt: recent,
          buyPriceMax: 6100,
          buyPriceMaxAt: recent,
        }),
      ],
    });
    const user = userEvent.setup();
    renderApp("/market/T4_BAG@1");

    expect(
      await screen.findByRole("heading", { level: 1, name: "Sac de l'adepte" }),
    ).toBeInTheDocument();
    const table = await screen.findByRole("table", { name: "" });
    expect(backend.calls.filter((c) => c.cmd === "refresh_prices")).toHaveLength(1);
    expect(backend.calls.find((c) => c.cmd === "refresh_prices")?.args).toEqual({
      itemId: "T4_BAG@1",
      region: "europe",
    });

    const lymhurst = within(table).getByRole("row", { name: /Lymhurst/ });
    expect(within(lymhurst).getByText("Achat le moins cher")).toBeInTheDocument();
    const bm = within(table).getByRole("row", { name: /Marché noir/ });
    expect(within(bm).getByText("Vente la mieux payée")).toBeInTheDocument();
    // Unknown prices are labelled, never shown as zero.
    const martlock = within(table).getByRole("row", { name: /Martlock/ });
    expect(within(martlock).getAllByText("Aucune donnée")).toHaveLength(2);
    expect(within(table).queryByText(/^0$/)).not.toBeInTheDocument();

    // The calculator link carries the best prices.
    const link = screen.getByRole("link", { name: "Calculer une marge" });
    expect(link.getAttribute("href")).toContain("buy=4800");
    expect(link.getAttribute("href")).toContain("sell=6100");

    // Switching enchantment navigates to the other variant.
    await user.click(screen.getByRole("link", { name: "4" }));
    expect(await screen.findByText("T4_BAG")).toBeInTheDocument();
  });

  it("shows every quality by default and keeps the calculator on one quality", async () => {
    installFakeBackend({
      catalog: sampleCatalog(),
      catalogImportedAt: "2026-12-08T10:00:00.000Z",
      remotePrices: [
        makePrice({ location: "caerleon", quality: 1, sellPriceMin: 5200, sellPriceMinAt: recent }),
        makePrice({ location: "caerleon", quality: 3, sellPriceMin: 4000, sellPriceMinAt: recent }),
        makePrice({
          location: "black_market",
          quality: 1,
          buyPriceMax: 6100,
          buyPriceMaxAt: recent,
        }),
        makePrice({
          location: "black_market",
          quality: 3,
          buyPriceMax: 3900,
          buyPriceMaxAt: recent,
        }),
      ],
    });
    renderApp("/market/T4_BAG@1");

    const quality = await screen.findByRole("combobox", { name: "Qualité" });
    expect(quality).toHaveDisplayValue("Toutes qualités");
    const table = await screen.findByRole("table", { name: "" });
    const caerleon = await within(table).findByRole("row", { name: /Caerleon/ });
    // The cheapest of all qualities, with the quality it belongs to.
    expect(within(caerleon).getByText(/^4\s000$/u)).toBeInTheDocument();
    expect(within(caerleon).getByText("Remarquable")).toBeInTheDocument();
    expect(screen.getByText(/quelle que soit la qualité/)).toBeInTheDocument();

    // Bought in outstanding quality (3): the sale price is that quality's, not the normal 6 100.
    const href =
      screen.getByRole("link", { name: "Calculer une marge" }).getAttribute("href") ?? "";
    expect(href).toContain("quality=3");
    expect(href).toContain("buy=4000");
    expect(href).toContain("sell=3900");
  });

  it("keeps cached prices and explains a rate limit", async () => {
    const cachedAt = new Date(Date.now() - 3_600_000).toISOString();
    installFakeBackend({
      catalog: sampleCatalog(),
      catalogImportedAt: "2026-12-08T10:00:00.000Z",
      prices: {
        "europe:T4_BAG": {
          itemId: "T4_BAG",
          region: "europe",
          prices: [
            makePrice({
              location: "martlock",
              sellPriceMin: 4321,
              sellPriceMinAt: cachedAt,
              retrievedAt: cachedAt,
            }),
          ],
        },
      },
      remotePrices: { code: "rate_limited", message: "429", retryAfterSecs: 42 },
    });
    renderApp("/market/T4_BAG");

    expect(
      await screen.findByText("La source limite le nombre de requêtes. Réessayez dans 42 s."),
    ).toBeInTheDocument();
    expect(
      screen.getByText("Actualisation impossible. Les prix affichés sont les derniers récupérés."),
    ).toBeInTheDocument();
    expect(screen.getByText("4 321")).toBeInTheDocument();
  });

  it("shows a clear message for an unknown item", async () => {
    installFakeBackend({ catalog: sampleCatalog() });
    renderApp("/market/T9_NOTHING");
    expect(await screen.findByText("Cet objet n'est pas dans le catalogue")).toBeInTheDocument();
  });
});

describe("margin calculator", () => {
  it("computes the profit from prefilled prices with the configured fees", async () => {
    installFakeBackend({ catalog: sampleCatalog() });
    const user = userEvent.setup();
    renderApp("/calculator?item=T4_BAG&buy=1000&sell=1500");

    expect(
      await screen.findByText(/Prérempli avec les prix de Sac de l'adepte/),
    ).toBeInTheDocument();
    const quantity = screen.getByLabelText("Quantité");
    await user.clear(quantity);
    await user.type(quantity, "10");
    // Prefilled sell price is the best buy order, so an instant sale: 15 000 − 600 tax − 10 000.
    expect(await screen.findByText("4 400")).toBeInTheDocument();
    expect(screen.queryByText(/Frais d'ordre de vente/)).not.toBeInTheDocument();

    await user.click(screen.getByLabelText("Compte Premium"));
    // Without Premium the tax doubles: 15 000 − 1 200 − 10 000.
    expect(await screen.findByText("3 800")).toBeInTheDocument();

    // A sell order adds the setup fee: 15 000 − 375 − 1 200 − 10 000.
    await user.selectOptions(screen.getAllByLabelText("Mode")[1]!, "order");
    expect(await screen.findByText("3 425")).toBeInTheDocument();

    await user.clear(screen.getAllByLabelText("Prix unitaire")[0]!);
    expect(
      await screen.findByText(
        "Renseignez un prix d'achat, un prix de vente et une quantité pour voir le résultat.",
      ),
    ).toBeInTheDocument();
  });
});

describe("net worth", () => {
  it("adds entries for the active profile and shows the change", async () => {
    const profile = makeProfile({ characterName: "Basilus" });
    const backend = installFakeBackend({
      profiles: [profile],
      settings: makeSettings({ activeProfileId: profile.id }),
      netWorth: [
        {
          id: "nw-1",
          profileId: profile.id,
          recordedOn: "2026-12-01",
          liquidSilver: 1_000_000,
          assetsEstimate: null,
          note: null,
          source: "manual",
          createdAt: "2026-12-01T10:00:00.000Z",
          updatedAt: "2026-12-01T10:00:00.000Z",
        },
      ],
    });
    const user = userEvent.setup();
    renderApp("/net-worth");

    expect(await screen.findByText("Premier relevé")).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Nouveau relevé" }));
    const dialog = await screen.findByRole("dialog", { name: "Nouveau relevé" });
    const date = within(dialog).getByLabelText("Date");
    await user.clear(date);
    await user.type(date, "2026-12-08");
    await user.type(within(dialog).getByLabelText("Silver disponible"), "1 200 000");
    await user.type(within(dialog).getByLabelText(/Valeur estimée des biens/), "300000");
    await user.click(within(dialog).getByRole("button", { name: "Créer" }));

    await waitFor(() => expect(backend.netWorth).toHaveLength(2));
    expect(backend.calls.find((c) => c.cmd === "create_net_worth")?.args).toEqual({
      profileId: profile.id,
      input: {
        recordedOn: "2026-12-08",
        liquidSilver: 1_200_000,
        assetsEstimate: 300_000,
        note: null,
      },
    });
    // 1 500 000 total vs 1 000 000 before.
    expect(await screen.findByText("+50 %")).toBeInTheDocument();
    expect(screen.getAllByText("Non renseigné")).toHaveLength(1);
  });

  it("asks for a profile first", async () => {
    installFakeBackend();
    renderApp("/net-worth");
    expect(await screen.findByText("Aucun profil actif")).toBeInTheDocument();
  });
});

describe("market fee settings", () => {
  it("validates and saves percentages typed with a comma", async () => {
    const backend = installFakeBackend();
    const user = userEvent.setup();
    renderApp("/settings");

    const setup = await screen.findByLabelText("Frais de création d'un ordre (%)");
    expect(setup).toHaveValue("2,5");
    await user.clear(setup);
    await user.type(setup, "80");
    await user.click(screen.getAllByRole("button", { name: "Enregistrer" })[0]!);
    expect(await screen.findByText("Saisissez un pourcentage entre 0 et 50.")).toBeInTheDocument();
    expect(backend.calls.some((c) => c.cmd === "update_settings")).toBe(false);

    await user.clear(setup);
    await user.type(setup, "3,25");
    await user.click(screen.getAllByRole("button", { name: "Enregistrer" })[0]!);
    await waitFor(() => expect(backend.settings.marketFees.setupFeePct).toBe(3.25));
  });
});

describe("network capture settings", () => {
  it("is off by default, explains Npcap when missing and saves the opt-in", async () => {
    const backend = installFakeBackend();
    const user = userEvent.setup();
    renderApp("/settings");

    const toggle = await screen.findByRole("checkbox", {
      name: "Observer le trafic d'Albion sur ce PC",
    });
    expect(toggle).not.toBeChecked();
    expect(
      await screen.findByText("Npcap n'est pas installé sur cet ordinateur"),
    ).toBeInTheDocument();

    await user.click(toggle);
    await waitFor(() => expect(backend.settings.captureEnabled).toBe(true));
  });

  it("shows that it listens once Npcap is present and capture is on", async () => {
    installFakeBackend({ npcapAvailable: true, settings: makeSettings({ captureEnabled: true }) });
    renderApp("/settings");
    expect(await screen.findByText("Écoute en cours sur 1 interface réseau.")).toBeInTheDocument();
    expect(screen.getByText("Aucun pour l'instant : lancez le jeu.")).toBeInTheDocument();
  });
});

describe("network capture without Npcap", () => {
  it("runs through the administrator companion and says so", async () => {
    installFakeBackend({ npcapAvailable: false, settings: makeSettings({ captureEnabled: true }) });
    renderApp("/settings");
    expect(
      await screen.findByText("Écoute en cours, sans Npcap (compagnon administrateur)."),
    ).toBeInTheDocument();
    expect(screen.getByText(/La capture fonctionne quand même/)).toBeInTheDocument();
  });
});
