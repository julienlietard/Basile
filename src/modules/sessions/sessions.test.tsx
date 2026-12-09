import { describe, expect, it } from "vitest";
import { screen, within } from "@testing-library/react";
import type { GameSession } from "@/core/contracts";
import { installFakeBackend, makeProfile, makeSettings, sampleCatalog } from "@/test/fakeBackend";
import { renderApp } from "@/test/render";

const minutesAgo = (m: number) => new Date(Date.now() - m * 60_000).toISOString();

function session(over: Partial<GameSession>): GameSession {
  return {
    id: "s1",
    startedAt: minutesAgo(80),
    lastActivityAt: minutesAgo(1),
    fameGained: 6_683,
    silverNet: -1_200,
    silverLooted: 2_151,
    loot: [],
    lootValue: 0,
    lootUnknown: 0,
    ...over,
  };
}

describe("play sessions", () => {
  it("lists sessions with time played, fame per hour, silver and loot", async () => {
    const profile = makeProfile({ characterName: "Basilus" });
    const bag = sampleCatalog()[1]!;
    installFakeBackend({
      profiles: [profile],
      settings: makeSettings({ activeProfileId: profile.id }),
      gameSessions: [
        session({
          loot: [
            {
              gameIndex: 1,
              quantity: 3,
              quality: 1,
              unitValue: 5_000,
              item: bag,
              totalValue: 15_000,
            },
          ],
          lootValue: 15_000,
          lootUnknown: 1,
        }),
        session({ id: "s2", startedAt: minutesAgo(300), lastActivityAt: minutesAgo(298) }),
      ],
    });
    renderApp("/sessions");

    const list = await screen.findByRole("list", { name: "Sessions de jeu" });
    const [current, old] = within(list)
      .getAllByRole("listitem", { name: "" })
      .filter((li) => li.querySelector("dl"));
    expect(within(current!).getByText("En cours")).toBeInTheDocument();
    expect(within(current!).getByText("1 h 19 min")).toBeInTheDocument();
    expect(within(current!).getByText(/^\+6\s683$/u)).toBeInTheDocument();
    // Purse went down: shown as a loss, not hidden.
    expect(within(current!).getByText(/^−1\s200$/u)).toBeInTheDocument();
    expect(within(current!).getByText("+ 1 sans valeur")).toBeInTheDocument();
    expect(within(current!).getByText(/^Sac de l'adepte ×3, 15\s000$/u)).toBeInTheDocument();
    // Two minutes long: no hourly rate that would mislead.
    expect(within(old!).getByText("Trop court")).toBeInTheDocument();
    expect(within(old!).queryByText("En cours")).not.toBeInTheDocument();
  });

  it("shows the session on the home page and explains how to get one", async () => {
    const profile = makeProfile({ characterName: "Basilus" });
    installFakeBackend({
      profiles: [profile],
      settings: makeSettings({ activeProfileId: profile.id }),
    });
    renderApp("/");
    expect(await screen.findByText("Session de jeu")).toBeInTheDocument();
    expect(
      await screen.findByText(/chaque session est enregistrée toute seule/),
    ).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Toutes les sessions/ })).toHaveAttribute(
      "href",
      "/sessions",
    );
  });
});
