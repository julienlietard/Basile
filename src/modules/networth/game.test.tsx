import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { installFakeBackend, makeProfile, makeSettings, sampleCatalog } from "@/test/fakeBackend";
import { renderApp } from "@/test/render";

const recent = new Date(Date.now() - 60_000).toISOString();

describe("net worth from the game", () => {
  it("explains how to get game data when nothing was captured", async () => {
    const profile = makeProfile();
    installFakeBackend({
      profiles: [profile],
      settings: makeSettings({ activeProfileId: profile.id }),
    });
    renderApp("/net-worth");
    expect(await screen.findByText("Pas encore de données du jeu")).toBeInTheDocument();
    expect(screen.getByRole("link", { name: "Ouvrir les paramètres" })).toHaveAttribute(
      "href",
      "/settings",
    );
  });

  it("shows the purse, each bank and its items, never counting unknown values", async () => {
    const profile = makeProfile({ characterName: "Basilus" });
    const bag = sampleCatalog()[1]!;
    installFakeBackend({
      profiles: [profile],
      settings: makeSettings({ activeProfileId: profile.id }),
      catalog: sampleCatalog().map((i) => ({ ...i, gameIndex: 1 })),
      netWorth: [
        {
          id: "nw-auto",
          profileId: profile.id,
          recordedOn: "2026-12-09",
          liquidSilver: 8_508_264,
          assetsEstimate: 2_500,
          note: null,
          source: "capture",
          createdAt: recent,
          updatedAt: recent,
        },
      ],
      gameOverview: {
        profileId: profile.id,
        character: {
          silver: 8_508_264,
          gold: 50,
          fame: 41_469_598,
          vitals: null,
          observedAt: recent,
        },
        equipment: null,
        guildBanks: [],
        bankValue: 2_500,
        bankUnknownItems: 1,
        banks: [
          {
            zoneId: "3007",
            zoneName: "Bank of Martlock",
            knownValue: 2_500,
            unknownItems: 1,
            tabs: [
              {
                tabIndex: 0,
                tabName: "Stuffs",
                observedAt: recent,
                knownValue: 2_500,
                unknownItems: 1,
                items: [
                  {
                    gameIndex: 1,
                    quantity: 2,
                    quality: 2,
                    unitValue: 1_250,
                    item: bag,
                    totalValue: 2_500,
                  },
                  {
                    gameIndex: null,
                    quantity: 1,
                    quality: null,
                    unitValue: null,
                    item: null,
                    totalValue: null,
                  },
                ],
              },
            ],
          },
        ],
      },
    });
    const user = userEvent.setup();
    renderApp("/net-worth");

    expect(await screen.findAllByText("8 508 264")).not.toHaveLength(0);
    expect(screen.getByText(/1 pile d'objets n'a pas de valeur estimée/)).toBeInTheDocument();
    expect(screen.getByText("Automatique")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: /Bank of Martlock/ }));
    const table = screen.getByRole("table", { name: "Bank of Martlock, Stuffs" });
    expect(within(table).getByText("Sac de l'adepte")).toBeInTheDocument();
    expect(within(table).getByText("Objet non décrit par le jeu")).toBeInTheDocument();
    expect(within(table).getByText("Sans valeur")).toBeInTheDocument();
  });
});

describe("guild banks", () => {
  it("are shown apart and never added to the character's banks", async () => {
    const profile = makeProfile({ characterName: "Basilus" });
    const bag = sampleCatalog()[1]!;
    const guildBank = {
      zoneId: "3007",
      zoneName: "Bank of Martlock",
      knownValue: 9_000_000,
      unknownItems: 0,
      tabs: [
        {
          tabIndex: 0,
          tabName: "Guild",
          observedAt: recent,
          knownValue: 9_000_000,
          unknownItems: 0,
          items: [
            {
              gameIndex: 1,
              quantity: 1,
              quality: 1,
              unitValue: 9_000_000,
              item: bag,
              totalValue: 9_000_000,
            },
          ],
        },
      ],
    };
    installFakeBackend({
      profiles: [profile],
      settings: makeSettings({ activeProfileId: profile.id }),
      gameOverview: {
        profileId: profile.id,
        character: { silver: 100, gold: null, fame: null, vitals: null, observedAt: recent },
        equipment: null,
        banks: [],
        guildBanks: [guildBank],
        bankValue: 0,
        bankUnknownItems: 0,
      },
    });
    renderApp("/net-worth");
    const section = await screen.findByRole("region", { name: "Banques de guilde" });
    expect(screen.queryByText("Équipement porté")).not.toBeInTheDocument();
    expect(
      within(section).getByText(/n'est pas comptée dans votre patrimoine/),
    ).toBeInTheDocument();
    expect(screen.getByText("Aucune banque relevée")).toBeInTheDocument();
  });
});

describe("gear value", () => {
  it("says the value is not known yet rather than showing 0", async () => {
    const profile = makeProfile({ characterName: "Basilus" });
    installFakeBackend({
      profiles: [profile],
      settings: makeSettings({ activeProfileId: profile.id }),
      gameOverview: {
        profileId: profile.id,
        character: { silver: 100, gold: null, fame: null, vitals: null, observedAt: recent },
        equipment: {
          observedAt: recent,
          items: [{ slot: "bag", gameIndex: 1, item: null, quality: null, value: null }],
          knownValue: 0,
          unknownItems: 1,
        },
        banks: [],
        guildBanks: [],
        bankValue: 0,
        bankUnknownItems: 0,
      },
    });
    renderApp("/net-worth");
    expect(
      await screen.findByText("Valeur connue au prochain changement de zone"),
    ).toBeInTheDocument();
  });
});
