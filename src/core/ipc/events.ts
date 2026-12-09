import { listen } from "@tauri-apps/api/event";
import { isTauri } from "./invoke";

/** Events the backend pushes to the interface (names match the Rust constants). */
export const BACKEND_EVENTS = {
  /** The capture just stored game data: purse, equipment or a bank tab. */
  gameDataChanged: "game-data-changed",
} as const;

export type BackendEvent = (typeof BACKEND_EVENTS)[keyof typeof BACKEND_EVENTS];

/** Subscribes to a backend event; returns the unsubscribe function. No-op outside Tauri. */
export function onBackendEvent(event: BackendEvent, handler: () => void): () => void {
  if (!isTauri()) return () => undefined;
  let stop: (() => void) | null = null;
  let cancelled = false;
  void listen(event, handler)
    .then((unlisten) => {
      if (cancelled) unlisten();
      else stop = unlisten;
    })
    .catch(() => undefined);
  return () => {
    cancelled = true;
    stop?.();
  };
}
