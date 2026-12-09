import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { installFakeBackend, makeProfile, makeSettings } from "@/test/fakeBackend";
import { renderApp } from "@/test/render";

describe("automatic backups", () => {
  it("lists the daily backups and restores one after confirmation", async () => {
    const profile = makeProfile();
    const backend = installFakeBackend({
      profiles: [profile],
      settings: makeSettings({ activeProfileId: profile.id }),
      autoBackups: [
        {
          fileName: "basile-auto-2026-12-09.json",
          label: "2026-12-09",
          beforeRestore: false,
          sizeBytes: 20_480,
        },
        {
          fileName: "basile-before-restore-2026-12-08-1830.json",
          label: "2026-12-08-1830",
          beforeRestore: true,
          sizeBytes: 512,
        },
      ],
    });
    const user = userEvent.setup();
    renderApp("/settings");

    const list = await screen.findByRole("list", { name: "Sauvegardes automatiques" });
    expect(within(list).getByText("9 déc. 2026")).toBeInTheDocument();
    expect(within(list).getByText("Avant restauration (2026-12-08-1830)")).toBeInTheDocument();
    expect(within(list).getByText("20 Ko")).toBeInTheDocument();

    await user.click(within(list).getAllByRole("button", { name: "Restaurer" })[0]!);
    const dialog = await screen.findByRole("dialog", {
      name: "Restaurer la sauvegarde du 9 déc. 2026 ?",
    });
    await user.click(within(dialog).getByRole("button", { name: "Restaurer" }));
    await waitFor(() =>
      expect(backend.calls.find((c) => c.cmd === "restore_auto_backup")?.args).toEqual({
        fileName: "basile-auto-2026-12-09.json",
      }),
    );
  });
});

describe("character playing without a profile", () => {
  it("is offered on the home page once a profile exists", async () => {
    const profile = makeProfile({ characterName: "Basilus" });
    installFakeBackend({
      profiles: [profile],
      settings: makeSettings({ activeProfileId: profile.id }),
      detected: ["Basilus", "OnlyInFiles"],
      seenInGame: { Alt42: new Date(Date.now() - 120_000).toISOString() },
    });
    renderApp("/");
    const banner = await screen.findByRole("region", { name: "Personnage en jeu sans profil" });
    expect(within(banner).getByRole("button", { name: /Alt42/ })).toBeInTheDocument();
    // Names only found in the settings files are not pushed on the home page.
    expect(within(banner).queryByRole("button", { name: /OnlyInFiles/ })).not.toBeInTheDocument();
  });
});
