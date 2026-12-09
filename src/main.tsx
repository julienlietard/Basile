import { StrictMode } from "react";
import { createRoot } from "react-dom/client";
import { error as logError } from "@tauri-apps/plugin-log";
import { App } from "@/app/App";
import { detectLanguage, initI18n } from "@/core/i18n";
import { isTauri } from "@/core/ipc/invoke";
import { initAppearance } from "@/core/stores/appearance";
import "@/styles/globals.css";

initI18n(detectLanguage(navigator.language));
initAppearance();

if (isTauri()) {
  // Unhandled frontend errors end up in the same log file as the native layer.
  window.addEventListener("error", (e) => void logError(`[ui] ${e.message}`));
  window.addEventListener(
    "unhandledrejection",
    (e) => void logError(`[ui] unhandled rejection: ${String(e.reason)}`),
  );
}

const root = document.getElementById("root");
if (!root) throw new Error("#root element missing");

createRoot(root).render(
  <StrictMode>
    <App />
  </StrictMode>,
);
