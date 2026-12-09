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

## Phase 2 — Economy ✅ (increment 2)
Albion Online Data Project prices (throttled, 429-aware, cached in SQLite with source and retrieval
dates); item catalogue downloaded from ao-bin-dumps (11 406 items, FR/EN accent-insensitive search,
tier/enchantment filters); item page with city comparison (lowest sell / highest buy, freshness,
best cities), quality/region selectors and 30-day history chart; margin calculator with
configurable fees (Settings → Marché); manual net worth per profile with chart; backup v2.

Remaining / to verify:
- [x] **Licences**: ao-bin-dumps (no licence) kept by owner decision of 2026-12-09, personal use;
      revisit before any public distribution — see `DATA_SOURCES.md`.
- [ ] Fee defaults (4 % / 8 % / 2.5 %) are community-documented, not official — check in game.
- [ ] History chart: one outlier day can flatten the other cities (hide it with its chip); a robust
      scale could come later.
- [ ] Net worth: no automatic valuation of items (would need an inventory source we don't have).

## Phase 3 — Builds & character ✅ (increment 3)
Equipment data added to the catalogue (slot, two-handed, base item power, from ao-bin-dumps
`items.json`; 8 011 equipment entries); builds library (10 slots laid out like the in-game
equipment window, quality per item, content PvE/PvP/gathering/other, group solo/group/ZvZ, tags,
notes, favourites, duplication); estimated cost from cached AODP prices (one request per build,
partial totals flagged); side-by-side comparison (item power per slot, cost); manual progression
per character (mastery/specialisation trackers, target level, dated level history with chart);
backup v3.

Remaining / to verify:
- [ ] **Spells / passives** are not selectable: their names exist only in the 95 MB uncompressed
      `localization.json`. Notes field meanwhile. Could be done with a streaming parser later.
- [ ] Item power shown is the base value (normal quality, no mastery bonus): no official formula
      is applied for quality or average item power.
- [x] Item icons from the official render service, through a local disk cache (Market, Builds).
- [ ] Visual check of the new screens in the running app (startup and migration verified; screens
      covered by UI tests only).

## Automatic player data (owner priority, before phase 4)
Goal: nothing typed by hand while Albion runs. Order: official API, community API, passive local
observation (see `DATA_SOURCES.md`, Compliance).

- [x] Increment A: character names read from the game's settings on this PC, one-click profile;
      official gameinfo API synchronised automatically (guild, alliance, lifetime fame, history).
- [ ] Increment B: passive network capture (Npcap): silver, inventory, banks, loot, reputation,
      current zone; event decoding tested on recorded real traffic.
  - [x] B1: Npcap loaded at run time, read-only capture on the game's ports, Photon decoder,
        opt-in setting with live status, development recorder.
  - [x] B2: event codes mapped on real traffic: purse (silver, gold), items with the game's
        estimated value, banks (zone, tabs, content). Capture also works without Npcap through an
        elevated companion.
- [x] Increment C (first part): automatic daily net worth entry (purse + banks), banks shown per
      city with item names, visuals and values.
- [ ] Not possible so far: destiny board (nothing readable). To observe: fame gains, inventory
      of the character itself, guild bank.
- [ ] Increment C: use the captured data (net worth filled automatically, inventory value with
      market prices, fame per session).

## Phase 4 — Island & crafting
Island setup, plots and buildings, crops and animals, yields, focus, crafting/refining simulator.

## Phase 5 — World & activities
Cities/zones reference, map only with a suitable authorised source, guides, favourites, planning.

## Phase 6 — Polish
UX, performance, backup/restore polish, installer tests on clean machines, user documentation,
auto-update (later, not blocking).

AI assistant: postponed, not planned in these phases.
