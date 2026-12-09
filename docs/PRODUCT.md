# Product — Basile

**Promise**: all the information and tools useful to my Albion Online adventure, in one clear,
elegant and reliable desktop app.

- **Platform**: Windows 10/11, installable, own window (Tauri / WebView2).
- **Audience**: the author and a small group of friends. Distributed as an installer, no account.
- **Languages**: French (`fr-FR`) and English (`en-GB`) from day one.
- **Mode**: local-first. Personal data stays in a local SQLite database. Public APIs may be queried
  later through dedicated adapters. Local features work offline.
- **Out of scope for now**: AI assistant (explicitly postponed), cloud backend, accounts, telemetry.
- **Basile never plays for you**: it helps understand, prepare, track and optimise.

## Modules

| Module | Status |
| --- | --- |
| Dashboard (profile, goals, shortcuts, data sources; widgets toggle + reorder) | ✅ Increment 1 |
| Profiles (multi-profile, region EU/Americas/Asia, active profile) | ✅ Increment 1 |
| Goals (create, edit, complete/reopen, delete, numeric progress, due date) | ✅ Increment 1 |
| Settings (language, default region, active profile, backup export/import, diagnostics) | ✅ Increment 1 |
| Economy & market (prices by city, history, margin calculator, net worth) | ✅ Increment 2 |
| Builds (library, editor, cost estimate, comparison), progression | ✅ Increment 3 |
| Island & crafting (islands, harvests, crafting and refining simulator) | ✅ Phase 4 |
| World (map, routes, favourite zones) and activity guides | ✅ Phase 5 |

Activity guides are written by the player: Basile ships no guide text (advice changes with every
patch). Each guide carries the date it was last checked in game and is flagged after 90 days.

## Data honesty rules

- Unknown ≠ zero. Unknown values read "Non renseigné" / "Aucune donnée".
- No invented prices. No community data presented as official.
- Every imported value will carry its provider and dates; manual values are never silently
  overwritten by a sync (profiles already store `data_origin = manual`).
