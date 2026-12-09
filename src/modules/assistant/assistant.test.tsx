import { describe, expect, it } from "vitest";
import { screen, waitFor, within } from "@testing-library/react";
import userEvent from "@testing-library/user-event";
import { useAppearance } from "@/core/stores/appearance";
import { installFakeBackend, makeProfile, makeSettings } from "@/test/fakeBackend";
import { renderApp } from "@/test/render";

function setup() {
  const profile = makeProfile();
  installFakeBackend({
    profiles: [profile],
    settings: makeSettings({ activeProfileId: profile.id }),
  });
}

describe("appearance and assistant bubble", () => {
  it("opens the bubble, says the assistant is not there yet, and can be hidden then brought back", async () => {
    useAppearance.setState({ assistantBubble: true });
    setup();
    const user = userEvent.setup();
    renderApp("/");

    await user.click(await screen.findByRole("button", { name: /Assistant de Basile/ }));
    const card = await screen.findByRole("dialog", { name: "L'assistant de Basile" });
    expect(within(card).getByText(/Rien n'est envoyé nulle part/)).toBeInTheDocument();

    await user.click(within(card).getByRole("button", { name: "Masquer la bulle" }));
    await waitFor(() =>
      expect(screen.queryByRole("button", { name: /Assistant de Basile/ })).not.toBeInTheDocument(),
    );
    expect(JSON.parse(localStorage.getItem("basile.appearance") ?? "{}")).toMatchObject({
      assistantBubble: false,
    });

    await user.click(screen.getByRole("link", { name: "Paramètres" }));
    const bubble = await screen.findByRole("switch", { name: "Bulle de l'assistant" });
    expect(bubble).toHaveAttribute("aria-checked", "false");
    await user.click(bubble);
    expect(await screen.findByRole("button", { name: /Assistant de Basile/ })).toBeInTheDocument();
  });

  it("switches the theme from the settings and remembers it", async () => {
    useAppearance.setState({ theme: "system" });
    setup();
    const user = userEvent.setup();
    renderApp("/settings");

    const theme = await screen.findByRole("radiogroup", { name: "Thème" });
    expect(within(theme).getByRole("radio", { name: "Auto" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    await user.click(within(theme).getByRole("radio", { name: "Clair" }));
    expect(document.documentElement.dataset.theme).toBe("light");
    // Arrow keys move the choice, like native segmented controls.
    await user.keyboard("{ArrowRight}");
    expect(within(theme).getByRole("radio", { name: "Sombre" })).toHaveAttribute(
      "aria-checked",
      "true",
    );
    expect(document.documentElement.dataset.theme).toBe("dark");
    expect(JSON.parse(localStorage.getItem("basile.appearance") ?? "{}")).toMatchObject({
      theme: "dark",
    });
  });
});
