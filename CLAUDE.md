# CLAUDE.md — Basile

Basile is a Windows desktop companion for Albion Online (Tauri 2 + React 19 + Rust + SQLite).
Read `docs/` before significant changes: PRODUCT, ARCHITECTURE, DESIGN_SYSTEM, DATA_SOURCES, ROADMAP.

## Commands (run from the repo root, PowerShell or Git Bash)

| Task | Command |
| --- | --- |
| Run the desktop app (dev) | `pnpm tauri dev` |
| Build the installer | `pnpm tauri build` → `src-tauri/target/release/bundle/nsis/` |
| Everything at once | `pnpm check` (typecheck, lint, vitest, clippy, cargo test) |
| Frontend tests | `pnpm test` |
| Rust tests | `pnpm rust:test` |
| Format | `pnpm format` and `pnpm rust:fmt` |

**Running the app as Claude** (agent shells run inside the Claude desktop app, an MSIX package:
Windows redirects their writes to `%APPDATA%` into a private copy, which mixed with the real files
corrupts SQLite): always launch with a separate data folder, never on the user's real database:
`BASILE_DATA_DIR=E:\Basile\.dev-data pnpm tauri dev` (Git Bash: `BASILE_DATA_DIR=/e/Basile/.dev-data`).
Stopping that task leaves Vite running on port 1420: stop the `vite.js` process before relaunching.

Toolchain notes:
- The project pins its own Node runtime (`devEngines.runtime` in package.json + `.npmrc node-version`),
  because Vite 8 needs Node ≥ 20.19 and the machine Node may be older. pnpm downloads it.
- Because of a pnpm quirk with that runtime, **never call `pnpm` from inside a pnpm script or
  from Tauri hooks**: `tauri.conf.json` calls `vite` / `tsc` directly.
- Rust is installed with rustup (stable, MSVC). Cargo lives in `%USERPROFILE%\.cargo\bin`.

## Non-negotiable rules

- **Albion: never a cheat tool.** Never memory reading, DLL/code injection, client modification,
  injected overlay, packet sending/forging, bots, macros or automated game actions.
- **Data collection order** (owner decision 2026-12-09): official API first, then community API,
  then *passive* local observation (read-only network capture of the game's own traffic, local
  files, screen reading). Passive capture is opt-in, local only, never sends or alters anything and
  shares nothing off the PC. The owner accepts the ToS risk for this personal, non-shared tool.
- **No fake data**: never display an invented price or a misleading zero. `null` = unknown, shown as
  "Non renseigné" / "Aucune donnée". Community data is never labelled official.
- **No AI features** for now (explicitly postponed).
- **i18n**: no user-visible text hard-coded in components. FR (`fr-FR`) is the reference locale in
  `src/core/i18n/locales/fr-FR.ts`; `en-GB.ts` is type-checked against it.
- **Colours** only through tokens (`src/styles/tokens.css` → Tailwind `@theme`). No hex in components.
- **Layers**: React components → module `api.ts` (TanStack Query hooks) → `command()` typed IPC →
  Rust `commands/` (thin) → `application/` services → `domain/` + `infrastructure/database`.
  Components never call `invoke` directly.
- **Database**: migrations are additive only (`src-tauri/migrations/NNNN_*.sql`). Timestamps are UTC
  RFC 3339 strings; calendar dates `YYYY-MM-DD`. Writes that belong together use a transaction.
- Keep `src/core/contracts/index.ts` in sync with the Rust DTOs (serde camelCase).
- No `any`, `@ts-ignore` or abusive casts; don't delete failing tests to go green.

## Where things are

- `src/app` — router (hash history), providers, AppShell, navigation definition.
- `src/components/{ui,layout,feedback}` — generic UI, independent from business modules.
- `src/modules/<module>` — `api.ts` (IPC + hooks), pages, forms, validation.
- `src/test` — vitest setup, fake backend (`mockIPC`), render helper.
- `src-tauri/src` — `commands`, `application`, `domain`, `infrastructure/database`, `error.rs`.
- User data: `%APPDATA%\app.basile.desktop\basile.db`; logs: `%LOCALAPPDATA%\app.basile.desktop\logs`.
