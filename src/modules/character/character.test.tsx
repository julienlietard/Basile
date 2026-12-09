import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { installFakeBackend, makeProfile, makeSettings, makeStats } from "@/test/fakeBackend";
import { renderApp } from "@/test/render";
import { needsSync, SYNC_INTERVAL_MS } from "./api";

describe("official character data", () => {
  it("synchronises the active character on its own and shows guild and fame", async () => {
    const profile = makeProfile({ characterName: "Basilus" });
    const backend = installFakeBackend({
      profiles: [profile],
      settings: makeSettings({ activeProfileId: profile.id }),
      officialCharacters: {
        Basilus: {
          ...makeStats({ pveTotal: 40_782_325, killFame: 233_837 }),
          guildName: "Les Obsidiens",
        },
      },
    });
    renderApp("/");

    const panel = await screen.findByRole("region", { name: "Données officielles du personnage" });
    expect(await within(panel).findByText("Les Obsidiens")).toBeInTheDocument();
    expect(within(panel).getByText("40 782 325")).toBeInTheDocument();
    expect(within(panel).getByText("Sans alliance")).toBeInTheDocument();
    // Unknown values are labelled, never zero.
    expect(within(panel).getAllByText("Aucune donnée").length).toBeGreaterThan(0);
    expect(backend.calls.filter((c) => c.cmd === "sync_character")).toHaveLength(1);
    await waitFor(() =>
      expect(screen.getByText("API officielle Albion Online")).toBeInTheDocument(),
    );
  });

  it("explains a character that does not exist on the profile's server", async () => {
    const profile = makeProfile({ characterName: "Nobody", region: "asia" });
    installFakeBackend({
      profiles: [profile],
      settings: makeSettings({ activeProfileId: profile.id }),
    });
    renderApp("/");
    expect(
      await screen.findByText(/Personnage « Nobody » introuvable sur le serveur Asie/),
    ).toBeInTheDocument();
  });

  it("creates the profile of a character found on this PC in one click", async () => {
    const backend = installFakeBackend({
      detected: ["Basilus"],
      officialCharacters: { Basilus: makeStats({ pveTotal: 1_000 }) },
    });
    const user = userEvent.setup();
    renderApp("/");

    const found = await screen.findByRole("region", { name: "Personnages détectés sur ce PC" });
    await user.selectOptions(within(found).getByLabelText("Serveur"), "americas");
    await user.click(within(found).getByRole("button", { name: "Créer le profil Basilus" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Basilus" })).toBeInTheDocument();
    expect(backend.profiles[0]).toMatchObject({ characterName: "Basilus", region: "americas" });
    // The first profile becomes active and is synchronised without any click.
    await waitFor(() => expect(backend.calls.some((c) => c.cmd === "sync_character")).toBe(true));
    expect(
      screen.queryByRole("region", { name: "Personnages détectés sur ce PC" }),
    ).not.toBeInTheDocument();
  });

  it("re-synchronises only when the last sync is old", () => {
    const base = { profileId: "p", gameId: null, snapshots: [] };
    const now = Date.parse("2026-12-09T12:00:00.000Z");
    expect(needsSync({ ...base, syncedAt: null }, now)).toBe(true);
    expect(needsSync({ ...base, syncedAt: "2026-12-09T11:50:00.000Z" }, now)).toBe(false);
    expect(
      needsSync({ ...base, syncedAt: new Date(now - SYNC_INTERVAL_MS - 1).toISOString() }, now),
    ).toBe(true);
  });
});
