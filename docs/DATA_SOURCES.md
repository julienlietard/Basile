# Data sources — Basile

## Status (increment 1)

| Source | Use | Status in app | Verification |
| --- | --- | --- | --- |
| Local SQLite | profiles, goals, settings | Active | — |
| Albion Online Data Project (albion-online-data.com) | community market prices | **Listed, not configured** | **Not yet verified** (docs, terms, rate limits, regions) |
| Item catalogue / recipes (community dumps, e.g. ao-bin-dumps) | catalogue, recipes | Not listed | Not yet verified |
| Official publisher data | — | — | No official public API for profiles/stats is assumed |

No external request is made by Basile at this stage. The dashboard shows the market source as
"Non configurée" and no price anywhere.

## Checklist before integrating a provider (phase 2)

1. Confirm the API exists and responds; read its documentation.
2. Read the terms of use and licence; ask the project owner if anything is ambiguous.
3. Identify rate limits (honour HTTP 429 and `Retry-After`), regions (Europe/Americas/Asia hosts)
   and coverage.
4. Understand timestamps (observation date at source vs. retrieval date).
5. Write an isolated adapter in `src-tauri/src/infrastructure/integrations/<provider>/` behind a
   trait; bounded timeouts and retries.
6. Record fixtures for tests; standard tests never call the Internet.
7. Cache results in SQLite with provider, source date and retrieval date; keep the last valid
   cache when a refresh fails; record each refresh in `sync_runs`.
8. Display freshness; label community data as community data.
9. Update this document with the verified facts and limits.

## Data quality rules

- Keep the provider, the observation date (when available) and the retrieval date.
- Distinguish missing values from zero. Never invent a price.
- Item identifiers are stable and language-independent; handle tier, enchantment, quality and
  variants where relevant. Localised names come from the source with a clear fallback.
- Manual values are never silently overwritten by a sync.

## Compliance (Albion Online)

Basile is an external information and preparation companion. Never: memory reading, DLL/code
injection, client traffic interception (including packet-capture based data clients), scraping of
private endpoints, bots, macros, client modification, injected overlays. If a feature seems to need
any of that, it is not built; an alternative or the limitation is documented here.
