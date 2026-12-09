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
        ▲ ports.rs (MarketSource, CatalogSource)
        └─────────────────────────  infrastructure/integrations/ (http, aodp, catalog)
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
| Live data | Capture → `game-data-changed` event → interface refresh (≤ 0.4 s); market prices on screen every 3 min; official character every 10 min | |
| Fonts | Instrument Sans, bundled via @fontsource (offline) | |
| Logs | tauri-plugin-log → stdout + `%LOCALAPPDATA%\app.basile.desktop\logs\basile.log` (rotated, 5 × 2 MB) | Frontend errors forwarded to the same file |
| Tests | Vitest + Testing Library + `@tauri-apps/api/mocks` (fake backend); `cargo test` with in-memory SQLite | |
| Charts | Recharts 3 | Series colours `--bn-series-1..8`, validated for colour-vision deficiency on the dark surface; colour follows the city |
| HTTP | reqwest 0.13 (native-tls/SChannel, gzip, HTTPS only) | Only from Rust; the webview never calls the Internet |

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

## External data

- `application/ports.rs` defines the traits services depend on; `infrastructure/integrations`
  implements them (AODP prices/history, ao-bin-dumps catalogue). Tests use fixture fakes, never the
  network; the live checks are `#[ignore]` tests (`cargo test -- --ignored`).
- `http.rs`: one client per source, minimum interval between calls, blocks after a 429
  (`RateLimit-Reset` / `Retry-After`), one retry on timeout or 5xx, bounded body size.
- A failed refresh never touches the cache: the last valid data stays, the error is recorded in
  `data_sources.last_error` and `sync_runs`. Rules and facts: `DATA_SOURCES.md`.

## Database

- File: `%APPDATA%\app.basile.desktop\basile.db` (WAL, foreign keys ON, busy timeout 5 s).
- Migrations: `src-tauri/migrations/NNNN_name.sql`, applied at startup, additive only.
  0008 capture source status, 0009 sessions / guild banks / worn gear values, 0010 session
  widget, 0011 recipes, 0012 islands, 0013 seen characters, 0014 meta builds, 0015 world,
  0016 activity guides.
- Tables (v1): `player_profiles`, `user_settings` (key → JSON value), `goals`,
  `dashboard_widgets`, `data_sources`, `sync_runs`.
- Tables (v2, `0002_economy`): `catalog_items`, `market_prices`, `market_history` (cache, price
  `NULL` = unknown, never 0), `net_worth_entries` (per profile, cascade on delete).
- Tables (v3, `0003_builds_progression`): `catalog_items` gains `slot`, `two_handed`, `item_power`;
  `builds`, `build_slots` (no foreign key to the catalogue: an unknown item stays visible),
  `build_tags`; `progression_tracks` (per profile, cascade) and `progression_entries`.
- `0004_item_icons`: registers the official render service in `data_sources`. Icons themselves are
  files in the cache directory, not database rows.
- `0005_character_snapshots`: official character data per profile (stats as JSON, publisher time,
  retrieval time); registers the gameinfo API. Not exported in backups: re-fetched from the API.
- Development: `BASILE_DATA_DIR` moves the database to another folder (see CLAUDE.md). Agent shells
  inside the Claude desktop app are MSIX-virtualised and must never open the user's real database.
- Conventions: UUID v4 text ids; instants RFC 3339 UTC with ms (`2026-12-08T22:41:03.123Z`);
  calendar dates `YYYY-MM-DD`; `NULL` = unknown.
- If the database cannot be opened at startup, a native error dialog is shown and the error logged.

## Backup

Settings → Backup exports a versioned JSON (`format: "basile-backup", version: 6`) with settings
(market fees included), profiles, goals, dashboard layout, net worth entries, builds, progression,
islands with their harvests (v4), favourite zones (v5) and activity guides (v6). Versions 1 to 5
are still accepted.
Basile also writes one automatic backup a day (`<data>/backups`, 14 kept). Market cache,
catalogue, world reference, killboard statistics and MetaBattle guides are not exported (re-downloadable). Import validates the envelope, cross-references and every
record with the same domain rules, then replaces everything in **one transaction** (all or nothing).

## Security

- Capabilities (`src-tauri/capabilities/default.json`): `core:default`, `log:default`,
  `dialog:allow-open`, `dialog:allow-save`, `core:window:allow-set-theme`, and
  `opener:allow-open-url` limited to `https://metabattle.com/*` and `https://albiononline.com/*`
  (guide links open in the browser). Nothing else.
- CSP restricts scripts/styles/fonts to the app itself; no remote content. Network calls happen
  in Rust only, to the hosts listed in `DATA_SOURCES.md`, with an identifying User-Agent.
- Item icons: `img-src` allows the local `bnicon` scheme only. Its handler (`lib.rs`) validates the
  item id (`[A-Z0-9_@]`) before building a file name or a URL, so no path or host can be injected.
- Backup paths must end in `.json`; they come from the native file dialogs.
