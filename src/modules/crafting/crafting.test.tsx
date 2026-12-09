import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { CatalogItem, CraftingView } from "@/core/contracts";
import { installFakeBackend, makePrice } from "@/test/fakeBackend";
import { renderApp } from "@/test/render";

const recent = new Date(Date.now() - 60_000).toISOString();

const resource = (itemId: string, nameFr: string, tier: number): CatalogItem => ({
  itemId,
  baseId: itemId,
  tier,
  enchantment: 0,
  nameEn: nameFr,
  nameFr,
  slot: null,
  twoHanded: false,
  itemPower: null,
  gameIndex: null,
});

const planks = resource("T4_PLANKS", "Planches de pin", 4);
const wood = resource("T4_WOOD", "Bûches de pin", 4);
const lowerPlanks = resource("T3_PLANKS", "Planches de bouleau", 3);

const view: CraftingView = {
  item: planks,
  recipes: [
    {
      variant: 0,
      amount: 1,
      silver: 0,
      focus: 54,
      itemValue: 16,
      ingredients: [
        { itemId: "T4_WOOD", count: 2, returnable: true, item: wood },
        { itemId: "T3_PLANKS", count: 1, returnable: true, item: lowerPlanks },
      ],
    },
    {
      variant: 1,
      amount: 1,
      silver: 0,
      focus: 54,
      itemValue: null,
      ingredients: [{ itemId: "T4_WOOD", count: 1, returnable: true, item: wood }],
    },
  ],
};

function backend() {
  return installFakeBackend({
    catalog: [planks, wood, lowerPlanks],
    crafting: { T4_PLANKS: view },
    remotePricesByItem: {
      T4_WOOD: [
        makePrice({ location: "lymhurst", sellPriceMin: 100, sellPriceMinAt: recent }),
        makePrice({ location: "caerleon", sellPriceMin: 130, sellPriceMinAt: recent }),
      ],
      T3_PLANKS: [makePrice({ location: "lymhurst", sellPriceMin: 200, sellPriceMinAt: recent })],
      T4_PLANKS: [
        makePrice({
          location: "caerleon",
          sellPriceMin: 600,
          sellPriceMinAt: recent,
          buyPriceMax: 520,
          buyPriceMaxAt: recent,
        }),
      ],
    },
  });
}

describe("crafting simulator", () => {
  it("costs a refining with the return rate, taxes and the value of focus", async () => {
    const fake = backend();
    const user = userEvent.setup();
    renderApp("/crafting/T4_PLANKS");

    expect(await screen.findByRole("heading", { name: "Planches de pin" })).toBeInTheDocument();
    // One provider request for the output and every ingredient.
    await waitFor(() =>
      expect(fake.calls.filter((c) => c.cmd === "refresh_prices_for")).toHaveLength(1),
    );
    expect(screen.getByText(/Taux de retour : 15,3 %/)).toBeInTheDocument();

    const table = screen.getByRole("table");
    const woodRow = await within(table).findByRole("row", { name: /Bûches de pin/ });
    // 10 crafts × 2 = 20 logs, 3.1 returned, bought in the cheapest city (100).
    expect(within(woodRow).getByText("20")).toBeInTheDocument();
    expect(within(woodRow).getByText("−3,1")).toBeInTheDocument();
    expect(within(woodRow).getByText("100")).toBeInTheDocument();

    // A city specialised in this refining returns more.
    await user.selectOptions(screen.getByLabelText("Lieu de fabrication"), "refiningCity");
    expect(screen.getByText(/Taux de retour : 36,7 %/)).toBeInTheDocument();
    expect(screen.getByText(/silver par point/)).toBeInTheDocument();
    expect(screen.getByText("Non renseignés")).toBeInTheDocument();

    // The alternative recipe is offered.
    expect(screen.getByRole("radio", { name: "Recette 2" })).toBeInTheDocument();
  });

  it("never totals with a missing price and explains an item without recipe", async () => {
    const fake = backend();
    fake.remotePricesByItem = { T4_WOOD: [], T3_PLANKS: [], T4_PLANKS: [] };
    renderApp("/crafting/T4_PLANKS");
    expect(await screen.findByText(/2 prix manquants : total non calculé/)).toBeInTheDocument();
    expect(screen.queryByText(/^0$/)).not.toBeInTheDocument();
  });

  it("asks to update a catalogue without recipes", async () => {
    installFakeBackend({ catalog: [planks] });
    renderApp("/crafting");
    expect(
      await screen.findByRole("button", { name: /Mettre à jour le catalogue/ }),
    ).toBeInTheDocument();
  });
});
