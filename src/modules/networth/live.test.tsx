import { describe, expect, it } from "vitest";
import { screen } from "@testing-library/react";
import { emit } from "@tauri-apps/api/event";
import type { GameOverview } from "@/core/contracts";
import { installFakeBackend, makeProfile, makeSettings } from "@/test/fakeBackend";
import { renderApp } from "@/test/render";

const at = new Date(Date.now() - 30_000).toISOString();

function overview(profileId: string, silver: number): GameOverview {
  return {
    profileId,
    character: { silver, gold: null, fame: null, vitals: null, observedAt: at },
    equipment: null,
    guildBanks: [],
    banks: [],
    bankValue: 0,
    bankUnknownItems: 0,
  };
}

describe("live game data", () => {
  it("shows a new purse as soon as the backend says it stored one", async () => {
    const profile = makeProfile({ characterName: "Basilus" });
    const backend = installFakeBackend({
      profiles: [profile],
      settings: makeSettings({ activeProfileId: profile.id }),
      gameOverview: overview(profile.id, 1_000),
    });
    renderApp("/net-worth");
    expect(await screen.findByText("1 000")).toBeInTheDocument();

    backend.gameOverview = overview(profile.id, 2_500);
    await emit("game-data-changed");
    // Well under the 30 s safety poll: the notification triggered the refresh.
    expect(await screen.findByText("2 500", {}, { timeout: 2_000 })).toBeInTheDocument();
  });
});
