import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { i18n } from "@/core/i18n";
import { installFakeBackend, makeGoal, makeProfile, makeSettings } from "@/test/fakeBackend";
import { renderApp } from "@/test/render";

describe("first launch", () => {
  it("welcomes the user and creates the first profile, which becomes active", async () => {
    const backend = installFakeBackend();
    const user = userEvent.setup();
    renderApp("/");

    expect(
      await screen.findByRole("heading", { name: "Bienvenue dans Basile" }),
    ).toBeInTheDocument();
    await user.click(screen.getByRole("button", { name: "Créer mon profil" }));

    const dialog = await screen.findByRole("dialog", { name: "Nouveau profil" });
    await user.click(within(dialog).getByRole("button", { name: "Créer" }));
    expect(within(dialog).getByText("Ce champ est obligatoire.")).toBeInTheDocument();

    await user.type(within(dialog).getByLabelText("Nom du personnage"), "  Basilus  ");
    await user.selectOptions(within(dialog).getByLabelText("Serveur"), "americas");
    await user.click(within(dialog).getByRole("button", { name: "Créer" }));

    expect(await screen.findByRole("heading", { level: 1, name: "Basilus" })).toBeInTheDocument();
    expect(backend.calls.find((c) => c.cmd === "create_profile")?.args).toEqual({
      input: {
        characterName: "Basilus",
        region: "americas",
        guildName: null,
        externalCharacterId: null,
        notes: null,
      },
    });
    expect(backend.settings.activeProfileId).toBe(backend.profiles[0]?.id);
  });
});

describe("dashboard", () => {
  it("shows the active profile, its goals and community sources without fake values", async () => {
    const profile = makeProfile({ characterName: "Basilus", guildName: "Les Obsidiens" });
    installFakeBackend({
      profiles: [profile],
      goals: [
        makeGoal(profile.id, {
          title: "Réunir 1M silver",
          progressCurrent: 250_000,
          progressTarget: 1_000_000,
        }),
        makeGoal(profile.id, { title: "Ancien objectif", status: "completed" }),
      ],
      settings: makeSettings({ activeProfileId: profile.id }),
    });
    renderApp("/");

    expect(await screen.findByRole("heading", { level: 1, name: "Basilus" })).toBeInTheDocument();
    expect(await screen.findByText("Réunir 1M silver")).toBeInTheDocument();
    expect(screen.getByText("1 objectif en cours")).toBeInTheDocument();
    expect(screen.queryByText("Ancien objectif")).not.toBeInTheDocument();
    expect(await screen.findByText(/Données communautaires/)).toBeInTheDocument();
    // Unknown values are labelled explicitly; nothing pretends to be a price.
    expect(screen.getAllByText("Non renseigné").length).toBeGreaterThan(0);
    expect(screen.queryByText(/silver/i, { selector: "dd" })).not.toBeInTheDocument();
  });
});

describe("goals", () => {
  it("creates, completes and deletes a goal", async () => {
    const profile = makeProfile();
    const backend = installFakeBackend({
      profiles: [profile],
      settings: makeSettings({ activeProfileId: profile.id }),
    });
    const user = userEvent.setup();
    renderApp("/goals");

    await user.click(await screen.findByRole("button", { name: "Nouvel objectif" }));
    const dialog = await screen.findByRole("dialog", { name: "Nouvel objectif" });
    await user.type(within(dialog).getByLabelText("Intitulé"), "Maîtrise épée T8");
    await user.type(within(dialog).getByLabelText(/Valeur cible/), "100");
    await user.click(within(dialog).getByRole("button", { name: "Créer" }));

    expect(await screen.findByText("Maîtrise épée T8")).toBeInTheDocument();
    expect(screen.getByText("0 sur 100")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Marquer comme terminé" }));
    await waitFor(() => expect(backend.goals[0]?.status).toBe("completed"));
    await waitFor(() => expect(screen.queryByText("Maîtrise épée T8")).not.toBeInTheDocument());

    await user.click(screen.getByRole("tab", { name: /Terminés/ }));
    expect(await screen.findByText("Maîtrise épée T8")).toBeInTheDocument();

    await user.click(screen.getByRole("button", { name: "Plus d'actions : Maîtrise épée T8" }));
    await user.click(await screen.findByRole("menuitem", { name: "Supprimer" }));
    const confirm = await screen.findByRole("dialog", { name: "Supprimer cet objectif ?" });
    await user.click(within(confirm).getByRole("button", { name: "Supprimer" }));
    await waitFor(() => expect(backend.goals).toHaveLength(0));
  });

  it("asks for a profile when none is active", async () => {
    installFakeBackend();
    renderApp("/goals");
    expect(await screen.findByText("Aucun profil actif")).toBeInTheDocument();
  });
});

describe("settings", () => {
  it("switches the interface to English and persists the choice", async () => {
    const backend = installFakeBackend();
    const user = userEvent.setup();
    renderApp("/settings");

    await user.selectOptions(await screen.findByLabelText("Langue"), "en-GB");
    await waitFor(() => expect(backend.settings.language).toBe("en-GB"));
    expect(await screen.findByRole("heading", { level: 1, name: "Settings" })).toBeInTheDocument();
    expect(screen.getByRole("link", { name: /Dashboard/ })).toBeInTheDocument();

    await i18n.changeLanguage("fr-FR");
  });
});

describe("navigation", () => {
  it("reaches the activity guides from the sidebar", async () => {
    installFakeBackend();
    const user = userEvent.setup();
    renderApp("/");
    await user.click(await screen.findByRole("link", { name: /Activités et guides/ }));
    expect(
      await screen.findByRole("heading", { level: 1, name: "Activités et guides" }),
    ).toBeInTheDocument();
    expect(screen.queryByText(/Prévu/)).not.toBeInTheDocument();
  });
});
