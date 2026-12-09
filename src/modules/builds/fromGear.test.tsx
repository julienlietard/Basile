import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import type { GameOverview } from "@/core/contracts";
import {
  equipmentCatalog,
  installFakeBackend,
  makeBuild,
  makeProfile,
  makeSettings,
} from "@/test/fakeBackend";
import { renderApp } from "@/test/render";

const recent = new Date(Date.now() - 60_000).toISOString();

function wearing(profileId: string): GameOverview {
  const catalog = equipmentCatalog();
  const bow = catalog.find((i) => i.itemId === "T8_2H_BOW@3")!;
  const bag = catalog.find((i) => i.itemId === "T4_BAG")!;
  return {
    profileId,
    character: { silver: 1, gold: null, fame: null, vitals: null, observedAt: recent },
    equipment: {
      observedAt: recent,
      knownValue: 0,
      unknownItems: 0,
      items: [
        { slot: "main_hand", gameIndex: 1, item: bow, quality: 3, value: null },
        { slot: "bag", gameIndex: 2, item: bag, quality: null, value: null },
      ],
    },
    banks: [],
    guildBanks: [],
    bankValue: 0,
    bankUnknownItems: 0,
  };
}

describe("build from the gear worn in game", () => {
  it("opens the editor filled with the worn gear and creates the build", async () => {
    const profile = makeProfile({ characterName: "Basilus" });
    const backend = installFakeBackend({
      profiles: [profile],
      settings: makeSettings({ activeProfileId: profile.id }),
      catalog: equipmentCatalog(),
      gameOverview: wearing(profile.id),
    });
    const user = userEvent.setup();
    renderApp("/builds");

    await user.click(await screen.findByRole("button", { name: "Depuis mon équipement" }));
    expect(await screen.findByLabelText("Nom")).toHaveValue("Équipement de Basilus");
    await user.click(screen.getByRole("button", { name: "Créer" }));

    expect(
      await screen.findByRole("heading", { level: 1, name: "Équipement de Basilus" }),
    ).toBeInTheDocument();
    expect(backend.calls.find((c) => c.cmd === "create_build")?.args).toMatchObject({
      input: {
        slots: [
          { slot: "main_hand", itemId: "T8_2H_BOW@3", quality: 3 },
          // Quality not said by the game: normal.
          { slot: "bag", itemId: "T4_BAG", quality: 1 },
        ],
      },
    });
  });

  it("points to the saved build instead when the gear is already one", async () => {
    const profile = makeProfile({ characterName: "Basilus" });
    installFakeBackend({
      profiles: [profile],
      settings: makeSettings({ activeProfileId: profile.id }),
      catalog: equipmentCatalog(),
      gameOverview: wearing(profile.id),
      builds: [
        makeBuild({
          name: "Arc du dimanche",
          slots: [
            { slot: "main_hand", itemId: "T8_2H_BOW@3", quality: 3 },
            { slot: "bag", itemId: "T4_BAG", quality: 2 },
          ],
        }),
      ],
    });
    renderApp("/builds");
    expect(
      await screen.findByRole("link", { name: "Équipement actuel : Arc du dimanche" }),
    ).toBeInTheDocument();
    expect(screen.queryByRole("button", { name: "Depuis mon équipement" })).not.toBeInTheDocument();
  });
});
