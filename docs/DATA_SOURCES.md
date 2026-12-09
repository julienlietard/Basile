# Data sources — Basile

## Status (phase 2)

| Source | Use | Status in app | Official? |
| --- | --- | --- | --- |
| Local SQLite | profiles, goals, settings, net worth, caches | Active | — |
| Albion Online Data Project (AODP) | market prices and history | Active (on user request) | **No — community** |
| ao-data/ao-bin-dumps (GitHub) | item catalogue (IDs, FR/EN names) | Active (downloaded on user request) | **No — community extraction of game files** |
| Official publisher data | — | — | No official public market/catalogue API is used |

Basile never contacts these services on its own in the background: the catalogue is downloaded
when the user clicks "Télécharger le catalogue", prices/history when the user opens an item or
clicks "Actualiser". Nothing about the user (profile, character, net worth) is ever sent.

## Albion Online Data Project — verified 2026-12-08

- **What it is**: a community project that aggregates market orders uploaded by players running the
  "Albion Data Client". Basile only *reads* the public API; it never runs, bundles or recommends
  the data client (which observes the game's network traffic on contributors' machines — something
  Basile itself never does). The AODP FAQ states that Sandbox Interactive considers this way of
  analysing and viewing data acceptable. The site states it is not affiliated with Albion Online /
  Sandbox Interactive.
- **Hosts** (one per game server):
  - Europe: `https://europe.albion-online-data.com`;
  - Americas: `https://west.albion-online-data.com`;
  - Asia: `https://east.albion-online-data.com`.
- **Documentation**: Swagger at `/api/v2/swagger_doc` on each host.
- **Endpoints used**:
  - `/api/v2/stats/prices/{ids}.json?locations=…&qualities=…`: current minimum and maximum sell
    and buy order prices, each with its own observation date;
  - `/api/v2/stats/history/{ids}.json?locations=…&qualities=…&time-scale=24`: average price and
    volume per day (`time-scale` 1 = hourly, 6 = every 6 h, 24 = daily). This is computed from
    **sell orders only**.
- **Rate limits** (from the Swagger description):
  - 100 requests per minute and 300 requests per 5 minutes, per IP;
  - requests without `Accept-Encoding: gzip` (or deflate/br/zstd) are throttled much harder, at
    about 1 per 5 minutes;
  - HTTP 429 comes with `RateLimit-Reset` (epoch seconds); a client that ignores 429 gets a
    temporary 5-minute firewall ban;
  - items and locations should be grouped into one request, keeping the URL under 4096 characters.
- **How Basile complies**:
  - always sends gzip `Accept-Encoding`;
  - spaces its requests at least 700 ms apart;
  - one request per item view;
  - after a 429, refuses to call the host again until the reset time (or 60 s by default) and tells
    the user how long to wait;
  - 20 s timeout and one retry, only on network or 5xx errors.
- **Missing values**: the API encodes "no data" as price `0` with date `0001-01-01T00:00:00`.
  Basile maps both to `null` and shows "Aucune donnée". It never displays a zero price.
- **Timestamps** have no time-zone suffix. They are consistent with UTC: observation dates trail
  the server's GMT `Date` header by minutes to hours, never by a fixed one-hour offset. Basile
  stores them as UTC. This is an observed convention, not a documented one.
- **Coverage**: partial and uneven. It depends on contributors being present in each city, and
  since January 2024 part of the live market data is encrypted by the game. Prices can be hours or
  days old: Basile always shows the observation date and an age badge.
- **Terms / licence**: no formal terms of use, licence or attribution requirement was found. Basile
  credits the project in the UI and labels the data "communautaire, non officielle".
- **Locations requested**: Bridgewatch, Caerleon, Fort Sterling, Lymhurst, Martlock, Thetford,
  Brecilien, Black Market.

## Item catalogue (ao-data/ao-bin-dumps) — verified 2026-12-08

- **Source**: `https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/formatted/items.json`
  (about 24 MB uncompressed).
- **Content**: 12,255 entries `{UniqueName, Index, LocalizationNameVariable, LocalizedNames,
  LocalizedDescriptions}`. `LocalizedNames` maps locale tags (`EN-US`, `FR-FR`, …) to names.
  849 entries have no names (internal or quest items); Basile skips them.
- **Identifiers**: `UniqueName` is language-independent.
  - Tier is the `T<n>_` prefix (T1–T8; some items have none).
  - Enchantment is the `@<n>` suffix (`T4_BAG@1`; resources use the form `T4_ORE_LEVEL1@1`).
  - Quality (1 Normal … 5 Masterpiece) is not part of the ID; it is a market dimension.
- **Licence**: the repository declares **no licence**; the data is extracted from the game client.
  To avoid redistributing it, Basile does **not** bundle it in the installer: each user's copy
  downloads it directly from GitHub on demand, like any other client of that file.
  **Decision (project owner, 2026-12-09):** keep ao-bin-dumps for now — Basile is a personal app,
  not meant for public distribution. Revisit before any wider release.
- **Names**: FR or EN as the UI language; falls back to the other language, then to the ID.
- **Equipment data** (phase 3, verified 2026-12-09): `.../master/items.json` (about 18 MB, the game's
  item definitions converted from XML). Basile reads only `@uniquename`, `@slottype`
  (mainhand, offhand, head, armor, shoes, cape, bag, mount, food, potion), `@shopcategory`,
  `@twohanded`, `@itempower` and `enchantments/enchantment/@itempower`. Items whose shop category is
  vanity, other or crafting are left out (they share slot types with real gear). Lists with one
  element appear as a single object (XML conversion); the parser accepts both. Result on the live
  file: 11 406 catalogue entries, 8 011 with a slot (enchantment variants included).
- **Not used**: `spells.json` (no display names) and `localization.json` (95 MB, served without
  compression) — so spells cannot be chosen in builds yet.

## Market fees (calculator defaults)

The margin calculator uses configurable fees (Paramètres → Marché):

| Fee | Default |
| --- | --- |
| Sales tax, with Premium | 4 % |
| Sales tax, without Premium | 8 % |
| Setup fee on a sell or buy order | 2.5 % |

These defaults come from community guides, not from an official publisher statement; sources
disagree on the setup fee. The UI says so and lets the user change them.

## Data quality rules

- Keep the provider, the observation date (when available) and the retrieval date.
- Distinguish missing values from zero. Never invent a price.
- A failed refresh never deletes cached data: the last valid values stay, with their dates.
- Item identifiers are stable and language-independent; handle tier, enchantment, quality and
  variants where relevant. Localised names come from the source with a clear fallback.
- Manual values (net worth, settings) are never touched by a sync.
- Tests never call the Internet: they use the fixtures in `src-tauri/fixtures/`, captured from the
  real API on 2026-12-08, and a local loopback HTTP server for transport behaviour (429, gzip).

## Compliance (Albion Online)

Basile is an external information and preparation companion. Never: memory reading, DLL/code
injection, client traffic interception (including packet-capture based data clients), scraping of
private endpoints, bots, macros, client modification, injected overlays. If a feature seems to need
any of that, it is not built; an alternative or the limitation is documented here.
