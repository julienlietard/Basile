# Roadmap — Basile

## Phase 0 — Foundations ✅
Tauri 2 + React 19 + TS strict + Vite 8; ESLint, Prettier, Vitest, clippy, rustfmt; design tokens;
AppShell + navigation; i18n FR/EN; SQLite + migrations; logs and error handling.

## Phase 1 — Dashboard & profiles ✅ (increment 1)
Profiles CRUD + active profile + regions; goals CRUD + complete/reopen + progress + due date;
dashboard widgets (profile, goals, shortcuts, data sources) with show/hide and reorder persisted;
loading/empty/error states; settings (language, default region, active profile); JSON backup
export/import; diagnostics; NSIS installer.

Remaining / to verify:
- [ ] Install, launch and uninstall tested on a **clean** Windows machine (only tested on the dev machine).
- [ ] "Recent activity in Basile" widget (needs an activity log table) — deferred.
- [ ] "Stale"/"offline" states will only matter once an external source exists (phase 2).

## Phase 2 — Economy (next)
1. Verify and integrate a price source (Albion Online Data Project) following `DATA_SOURCES.md`.
2. Item catalogue and search (stable ids, tier/enchantment/quality).
3. City comparison, buy/sell distinction, history, cache and freshness.
4. Margin calculator, configurable taxes and fees, manual net worth tracking.

## Phase 3 — Builds & character
Equipment catalogue, build editor, tags/duplicates/favourites, estimated cost, comparison,
mastery goals and manual progression.

## Phase 4 — Island & crafting
Island setup, plots and buildings, crops and animals, yields, focus, crafting/refining simulator.

## Phase 5 — World & activities
Cities/zones reference, map only with a suitable authorised source, guides, favourites, planning.

## Phase 6 — Polish
UX, performance, backup/restore polish, installer tests on clean machines, user documentation,
auto-update (later, not blocking).

AI assistant: postponed, not planned in these phases.
