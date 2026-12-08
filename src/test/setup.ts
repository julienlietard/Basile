import "@testing-library/jest-dom/vitest";
import { afterEach } from "vitest";
import { cleanup } from "@testing-library/react";
import { clearMocks } from "@tauri-apps/api/mocks";
import { initI18n } from "@/core/i18n";
import { useToastStore } from "@/core/stores/toast";
import { useUiStore } from "@/core/stores/ui";

initI18n("fr-FR");

// jsdom gaps used by Radix and the app shell.
class ResizeObserverStub {
  observe() {}
  unobserve() {}
  disconnect() {}
}
globalThis.ResizeObserver ??= ResizeObserverStub;
Element.prototype.scrollTo ??= function scrollTo() {};
Element.prototype.hasPointerCapture ??= () => false;
Element.prototype.scrollIntoView ??= function scrollIntoView() {};

afterEach(() => {
  cleanup();
  clearMocks();
  useToastStore.setState({ toasts: [] });
  useUiStore.setState({ profileDialog: null, goalDialog: null });
});
