# Architecture — Basile

```
React UI (src/modules/*, src/components/*)
   │  TanStack Query hooks in each module's api.ts
   ▼
command<C>() — typed IPC (src/core/ipc/invoke.ts, contracts in src/core/contracts)
   │  Tauri invoke, errors normalised to AppError { code, message, field? }
   ▼
Rust commands/ (thin: deserialize → service → serialize)
   ▼
application/ services (validation, transactions, use cases)
   ▼
domain/ (pure types and rules)   infrastructure/database/ (SQLx repositories, migrations)
                                  infrastructure/integrations/ (future API adapters)
```

## Stack and decisions

| Area | Choice | Notes |
| --- | --- | --- |
| Shell | Tauri 2 (WebView2) | NSIS installer, per-user install, WebView2 bootstrapper |
| Native | Rust stable (edition 2024) | |
| DB | SQLite via SQLx 0.9 (runtime queries, no compile-time macros) | No `DATABASE_URL` needed to build; migrations embedded with `sqlx::migrate!` |
| UI | React 19 + TypeScript strict, Vite 8 | |
| Styles | Tailwind CSS 4 with tokens in `src/styles/tokens.css` | |
| Primitives | Radix Dialog / DropdownMenu, hand-written components | shadcn/ui not added: a dozen small components were enough |
| Routing | React Router 7, **hash history** | No server fallback needed in the webview |
| Server state | TanStack Query (`staleTime: Infinity`, explicit invalidation) | Local data only changes through our mutations |
| Client state | Zustand (toasts, global dialogs) | |
| i18n | i18next + react-i18next, resources as typed TS objects | Missing EN key = type error |
| Icons | lucide-react | |
| Fonts | Instrument Sans + Fraunces, bundled via @fontsource (offline) | |
| Logs | tauri-plugin-log → stdout + `%LOCALAPPDATA%\app.basile.desktop\logs\basile.log` (rotated, 5 × 2 MB) | Frontend errors forwarded to the same file |
| Tests | Vitest + Testing Library + `@tauri-apps/api/mocks` (fake backend); `cargo test` with in-memory SQLite | |
| Charts | Recharts — **not added yet** (no chart in increment 1) | |

Decisions that deviate from the initial brief or need explaining:

1. **Node runtime pinned per project** (`devEngines.runtime`, `.npmrc node-version`): the machine
   had Node 20.18, Vite 8/rolldown requires ≥ 20.19. Pinning avoids touching the system Node.
   Consequence: Tauri hooks call `vite`/`tsc` directly (nested `pnpm` breaks with that runtime).
2. **Hash router** rather than browser history: reloading a deep route never depends on asset
   fallback behaviour in the custom protocol.
3. **Typed IPC by hand** (`Commands` map in contracts) instead of tauri-specta: fewer moving parts;
   revisit if the command count grows a lot.
4. **No E2E tests yet**: Tauri WebDriver on Windows needs msedgedriver version-matched to WebView2;
   not worth it at this size. The full UI flows are covered by Vitest against a fake backend, and
   the real rules by Rust integration tests on SQLite.

## Database

- File: `%APPDATA%\app.basile.desktop\basile.db` (WAL, foreign keys ON, busy timeout 5 s).
- Migrations: `src-tauri/migrations/NNNN_name.sql`, applied at startup, additive only.
- Tables (v1): `player_profiles`, `user_settings` (key → JSON value), `goals`,
  `dashboard_widgets`, `data_sources`, `sync_runs`. Future modules add their own tables when built.
- Conventions: UUID v4 text ids; instants RFC 3339 UTC with ms (`2026-12-08T22:41:03.123Z`);
  calendar dates `YYYY-MM-DD`; `NULL` = unknown.
- If the database cannot be opened at startup, a native error dialog is shown and the error logged.

## Backup

Settings → Backup exports a versioned JSON (`format: "basile-backup", version: 1`) with settings,
profiles, goals and dashboard layout. Import validates the envelope, cross-references and every
record with the same domain rules, then replaces everything in **one transaction** (all or nothing).

## Security

- Capabilities (`src-tauri/capabilities/default.json`): `core:default`, `log:default`,
  `dialog:allow-open`, `dialog:allow-save`. Nothing else.
- CSP restricts scripts/styles/fonts to the app itself; no remote content.
- Backup paths must end in `.json`; they come from the native file dialogs.
