import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { CatalogItem } from "@/core/contracts";
import { installFakeBackend, makePrice, makeProfile, makeSettings } from "@/test/fakeBackend";
import { renderApp } from "@/test/render";
import { daysBefore, daysBetween, harvestTotals, instantSaleValue } from "./logic";

const item = (itemId: string, nameFr: string): CatalogItem => ({
  itemId,
  baseId: itemId,
  tier: 4,
  enchantment: 0,
  nameEn: nameFr,
  nameFr,
  slot: null,
  twoHanded: false,
  itemPower: null,
  gameIndex: null,
});
const seed = item("T4_FARM_CARROT_SEED", "Graines de carotte");
const carrot = item("T4_CARROT", "Carotte");

describe("island logic", () => {
  it("adds up recent harvests and values them at the best buy order", () => {
    expect(daysBefore("2026-12-09", 30)).toBe("2026-11-09");
    expect(daysBetween("2026-12-01", "2026-12-09")).toBe(8);
    const harvest = (on: string, quantity: number) => ({
      id: on,
      islandId: "i",
      plotId: null,
      harvestedOn: on,
      itemId: "T4_CARROT",
      quantity,
      createdAt: "",
      item: carrot,
    });
    const totals = harvestTotals(
      [harvest("2026-12-09", 54), harvest("2026-12-01", 40), harvest("2026-10-01", 99)],
      "2026-11-09",
    );
    expect(totals).toEqual([{ itemId: "T4_CARROT", item: carrot, quantity: 94 }]);
    expect(
      instantSaleValue([
        makePrice({ location: "caerleon", buyPriceMax: 30 }),
        makePrice({ location: "lymhurst", buyPriceMax: 42 }),
        makePrice({ location: "martlock", quality: 2, buyPriceMax: 99 }),
      ]),
    ).toBe(42);
    expect(instantSaleValue([])).toBeNull();
  });
});

describe("island page", () => {
  it("creates an island, plants a plot and values a recorded harvest", async () => {
    const profile = makeProfile({ characterName: "Basilus" });
    installFakeBackend({
      profiles: [profile],
      settings: makeSettings({ activeProfileId: profile.id }),
      catalog: [seed, carrot],
      remotePricesByItem: {},
      prices: {
        "europe:T4_CARROT": {
          itemId: "T4_CARROT",
          region: "europe",
          prices: [makePrice({ location: "lymhurst", buyPriceMax: 40 })],
        },
      },
    });
    const user = userEvent.setup();
    renderApp("/island");

    await user.click((await screen.findAllByRole("button", { name: "Nouvelle île" }))[0]!);
    const dialog = await screen.findByRole("dialog", { name: "Nouvelle île" });
    await user.type(within(dialog).getByLabelText("Nom"), "Île de Martlock");
    await user.selectOptions(within(dialog).getByLabelText(/Niveau/), "4");
    await user.click(within(dialog).getByRole("button", { name: "Créer" }));
    expect(await screen.findByText("Île de Martlock")).toBeInTheDocument();
    expect(screen.getByText("Niveau 4")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Ajouter une parcelle" }));
    const plotDialog = await screen.findByRole("dialog", { name: "Nouvelle parcelle" });
    await user.type(within(plotDialog).getByLabelText(/Planté ou élevé/), "carotte");
    await user.click(await within(plotDialog).findByRole("button", { name: /Graines de carotte/ }));
    await user.click(within(plotDialog).getByRole("button", { name: "Enregistrer" }));
    const plot = await screen.findByRole("listitem", { name: "Ferme 1" });
    expect(within(plot).getByText("Graines de carotte")).toBeInTheDocument();

    const harvests = screen.getByRole("region", { name: "Récoltes" });
    await user.type(within(harvests).getByLabelText("Récolte"), "Carotte");
    await user.click(await within(harvests).findByRole("button", { name: /Carotte$/ }));
    await user.type(within(harvests).getByLabelText("Quantité"), "54");
    await user.click(within(harvests).getByRole("button", { name: "Noter" }));

    // 54 carrots at the best buy order (40): 2 160.
    await waitFor(() =>
      expect(within(harvests).getByText(/Valeur estimée : 2\s160 silver/u)).toBeInTheDocument(),
    );
  });

  it("asks for a profile first", async () => {
    installFakeBackend({});
    renderApp("/island");
    expect(await screen.findByText("Aucun profil")).toBeInTheDocument();
  });
});
