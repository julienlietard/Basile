import { create } from "zustand";
import { getCurrentWindow } from "@tauri-apps/api/window";
import { isTauri } from "@/core/ipc/invoke";

/**
 * Display preferences of this device (not profile data, not in backups): theme and the
 * assistant bubble. Kept in localStorage and applied to <html data-theme> before first paint.
 */
export const THEME_PREFERENCES = ["system", "light", "dark"] as const;
export type ThemePreference = (typeof THEME_PREFERENCES)[number];
export type Theme = "light" | "dark";

const STORAGE_KEY = "basile.appearance";

interface Stored {
  theme: ThemePreference;
  assistantBubble: boolean;
}

const DEFAULTS: Stored = { theme: "system", assistantBubble: true };

function load(): Stored {
  try {
    const raw: unknown = JSON.parse(localStorage.getItem(STORAGE_KEY) ?? "null");
    if (raw && typeof raw === "object") {
      const r = raw as Partial<Record<keyof Stored, unknown>>;
      return {
        theme: THEME_PREFERENCES.includes(r.theme as ThemePreference)
          ? (r.theme as ThemePreference)
          : DEFAULTS.theme,
        assistantBubble:
          typeof r.assistantBubble === "boolean" ? r.assistantBubble : DEFAULTS.assistantBubble,
      };
    }
  } catch {
    // Unreadable value: defaults.
  }
  return DEFAULTS;
}

function systemTheme(): Theme {
  return window.matchMedia?.("(prefers-color-scheme: light)").matches ? "light" : "dark";
}

export function resolveTheme(preference: ThemePreference): Theme {
  return preference === "system" ? systemTheme() : preference;
}

function paint(theme: Theme) {
  document.documentElement.dataset.theme = theme;
}

/**
 * The native title bar follows the choice. In Auto, the window is handed back to Windows:
 * the webview's prefers-color-scheme comes from the window, so forcing it would make "Auto"
 * stick to the last forced theme.
 */
function syncWindow(preference: ThemePreference) {
  if (!isTauri()) return;
  try {
    void getCurrentWindow()
      .setTheme(preference === "system" ? null : preference)
      .catch(() => undefined);
  } catch {
    // No native window (tests, plain browser): the page alone changes.
  }
}

/** Applies a theme, cross-fading the whole window when the webview can. */
function transitionTo(theme: Theme) {
  if (document.documentElement.dataset.theme === theme) return;
  const reduced = window.matchMedia?.("(prefers-reduced-motion: reduce)").matches ?? false;
  if (!reduced && typeof document.startViewTransition === "function") {
    document.startViewTransition(() => paint(theme));
  } else {
    paint(theme);
  }
}

interface AppearanceState extends Stored {
  setTheme: (theme: ThemePreference) => void;
  setAssistantBubble: (visible: boolean) => void;
}

function save(state: Stored) {
  try {
    localStorage.setItem(STORAGE_KEY, JSON.stringify(state));
  } catch {
    // Storage unavailable: the choice lasts for this session.
  }
}

export const useAppearance = create<AppearanceState>((set, get) => ({
  ...load(),
  setTheme: (theme) => {
    set({ theme });
    save({ theme, assistantBubble: get().assistantBubble });
    syncWindow(theme);
    // In Auto, the system's answer may arrive a moment later: the media listener follows it.
    transitionTo(resolveTheme(theme));
  },
  setAssistantBubble: (assistantBubble) => {
    set({ assistantBubble });
    save({ theme: get().theme, assistantBubble });
  },
}));

/** Call once before rendering: paints the stored theme and follows system changes. */
export function initAppearance() {
  const { theme } = useAppearance.getState();
  syncWindow(theme);
  paint(resolveTheme(theme));
  window.matchMedia?.("(prefers-color-scheme: light)").addEventListener("change", () => {
    if (useAppearance.getState().theme === "system") transitionTo(systemTheme());
  });
}
