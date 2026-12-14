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

## Phase 4 — Island & crafting (increments 4a and 4b)
- [x] 4a: recipes imported with the catalogue (12 897 recipes, enchanted variants, alternatives);
      crafting and refining simulator: return rate by place and focus, resources to buy at the
      cheapest city, sale (order or instant) with market taxes, station fee, profit, value of a
      focus point. Community figures labelled as such.
- [x] 4b: islands (personal or guild, level, notes), plots with building, crop or animal and
      planting date, harvest log, last 30 days valued at the best buy order; in backups (v4).
- [ ] Later: mastery/specialisation focus reductions, quality outcomes of crafting, journals,
      island yields if a reliable source appears, harvests read from the game.

## Reliability (2026-12-09)
- [x] Automatic daily backups (`<data>/backups`, 14 days kept), restorable from Settings with a
      safety copy of the current state first.
- [x] Characters seen playing without a profile are remembered and offered on the home page.

## Meta builds (2026-12-09)
- [x] PvP statistics from the official killboard: collection on demand then hourly, 30 days kept,
      ranking by weapon or full build, filters (server, period, group size, minimum fights,
      search by item name), detail (group sizes, food, potions, mounts, sets of a weapon).
- [x] PvE and PvP guides from the MetaBattle wiki: activity, role, PvE/PvP, search on title,
      items (FR/EN) and spells; old guides flagged; link to the guide.
- [x] "Créer un build" from a statistic or a guide (gear, consumables, content, group size).
- [ ] Later: PvE statistics need a source (none found); per-role weighting for group fights;
      spell choices (the killboard gives none).

## Next ideas
- AI assistant (postponed by decision): would reason on Basile's local data (builds, prices,
  sessions, meta statistics) to judge a build for a given activity.

## Phase 5 — World & activities
- [x] 5a World (2026-12-09): world reference from the game files (414 zones, PvP colour, tier,
      biome, region, dungeon entrances, 651 links with the city portals); schematic map drawn by
      Basile (Royal Continent, Outlands, all); zone search and detail with neighbours; route
      planner avoiding black or red and black zones; favourite zones with a note (backups v5).
- [x] 5b Activity guides (2026-12-09): the player's own guides for 19 activities (PvE, PvP,
      economy), text with headings, bullets and numbered steps, a "before you go" checklist ticked
      on screen, tags, source, linked builds and zones (shown on the build and the zone too),
      favourites, search, verification date with "checked today" and a flag after 90 days
      (backups v6). Basile writes no guide text itself.
- [ ] Later: Roads of Avalon (no static source), resources per zone (no reliable source yet).

## Beta 0.3.0-beta.1 (2026-12-14)
Installer built from everything up to phase 5b; test guide in `docs/BETA.md`. Checked on the
release build with the development data: upgrade from the previous database (migration 0016),
guide creation and display, checklist, link from a guide to its zone on the map.

## Phase 6 — Polish
UX, performance, backup/restore polish, installer tests on clean machines, user documentation,
auto-update (later, not blocking).

AI assistant: postponed, not planned in these phases.
