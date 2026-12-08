import { invoke } from "@tauri-apps/api/core";
import type { AppErrorCode, CommandName, Commands } from "@/core/contracts";

/** Normalised error thrown by every IPC call. */
export class AppError extends Error {
  readonly code: AppErrorCode;
  readonly field: string | undefined;

  constructor(code: AppErrorCode, message: string, field?: string) {
    super(message);
    this.name = "AppError";
    this.code = code;
    this.field = field;
  }
}

function isErrorPayload(
  value: unknown,
): value is { code: string; message: string; field?: string } {
  return (
    typeof value === "object" &&
    value !== null &&
    "code" in value &&
    "message" in value &&
    typeof value.code === "string" &&
    typeof value.message === "string"
  );
}

const KNOWN_CODES: readonly AppErrorCode[] = [
  "validation",
  "not_found",
  "database",
  "serialization",
  "io",
  "invalid_backup",
];

export function toAppError(error: unknown): AppError {
  if (error instanceof AppError) return error;
  if (isErrorPayload(error)) {
    const code = KNOWN_CODES.find((c) => c === error.code) ?? "unknown";
    return new AppError(code, error.message, error.field);
  }
  if (error instanceof Error) return new AppError("unknown", error.message);
  return new AppError("unknown", String(error));
}

/** True when running inside the Tauri webview (false in a plain browser / tests without mocks). */
export function isTauri(): boolean {
  return typeof window !== "undefined" && "__TAURI_INTERNALS__" in window;
}

/**
 * Typed entry point for every Tauri command. React components never call this
 * directly: they go through module `api.ts` files and TanStack Query hooks.
 */
export async function command<C extends CommandName>(
  name: C,
  ...args: Commands[C]["args"] extends Record<string, never> ? [] : [Commands[C]["args"]]
): Promise<Commands[C]["result"]> {
  if (!isTauri()) {
    throw new AppError("ipc_unavailable", "Basile must run inside its desktop window.");
  }
  try {
    return await invoke<Commands[C]["result"]>(name, args[0]);
  } catch (error) {
    throw toAppError(error);
  }
}
