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
| Island & crafting | Phase 4 |
| World & activities/guides | Phase 5 |

Planned modules are visible in the sidebar with a "Planned" badge and a page describing what is
coming. They display **no data** until they are real.

## Data honesty rules

- Unknown ≠ zero. Unknown values read "Non renseigné" / "Aucune donnée".
- No invented prices. No community data presented as official.
- Every imported value will carry its provider and dates; manual values are never silently
  overwritten by a sync (profiles already store `data_origin = manual`).
