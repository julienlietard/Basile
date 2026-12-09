# Data sources — Basile

## Status (phase 3)

| Source | Use | Status in app | Official? |
| --- | --- | --- | --- |
| Local SQLite | profiles, goals, settings, net worth, caches | Active | — |
| Albion Online Data Project (AODP) | market prices and history | Active (on user request) | **No — community** |
| ao-data/ao-bin-dumps (GitHub) | item catalogue (IDs, FR/EN names) | Active (downloaded on user request) | **No — community extraction of game files** |
| Albion Online render service (Sandbox Interactive) | item icons (PNG) | Active (when an item is shown, then cached) | **Yes — official** |
| Albion Online gameinfo API (Sandbox Interactive) | character: guild, alliance, lifetime fame | Active (automatic for the active profile, every 30 min at most) | **Yes — official** |
| Albion client settings on this PC (read-only) | names of the characters played here | Active (read when a screen needs it) | Local game files |
| Passive capture of the game's network traffic | silver, inventory, banks, loot, reputation | **In progress**: capture and decoding ready, game events not yet mapped (needs Npcap) | Local, unofficial |
| Official publisher data (other) | — | — | No official public market/catalogue API is used |

Basile never contacts these services on its own in the background: the catalogue is downloaded
when the user clicks "Télécharger le catalogue", prices/history when the user opens an item or
clicks "Actualiser", an icon the first time an item is displayed. Nothing about the user (profile,
character, net worth) is ever sent.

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

## Character data (official gameinfo API) — verified 2026-12-09

- **Hosts**: Europe `https://gameinfo-ams.albiononline.com`, Americas
  `https://gameinfo.albiononline.com`, Asia `https://gameinfo-sgp.albiononline.com`;
  paths `/api/gameinfo/search?q={name}` and `/api/gameinfo/players/{id}`.
- **Content**: id, name, guild, alliance, kill/death fame, lifetime PvE fame by zone, gathering
  fame by resource, crafting, fishing, farming, Crystal League, and the time the publisher computed
  them (`LifetimeStatistics.Timestamp`). Equipment and inventory are present but empty: not usable.
  An empty guild or alliance (`""`) is stored as unknown, never as a name.
- **Linking**: the profile's name must match a character exactly (case-insensitive) on the
  profile's server; similar names are never linked. The official id is then stored on the profile
  (`external_character_id`) and reused.
- **Use**: synchronised automatically for the active profile when Basile opens if the last sync is
  older than 30 minutes, then every 30 minutes while it stays open; a button forces it. A new
  snapshot is stored only when the published data changed (`character_snapshots`); otherwise only
  the sync time moves. Pace: one request per second at most. No limit is published.
- **Privacy**: only the character name and its public id are sent, to the publisher's own API.

## Character names from the game's settings (local, read-only)

- `%USERPROFILE%\AppData\LocalLow\Sandbox Interactive GmbH\Albion Online Client\Profiles\*.profile`
  (JSON, a few KB) holds per-character keys such as `"MarketPlaceAutoFetch|<Name>"`. Basile reads
  those names to offer one-click profile creation. The server is not recorded there: the user picks
  it (default: the default server in Paramètres). Nothing is ever written to the game's folders.

## Passive network capture (in progress)

Built (`src-tauri/src/infrastructure/capture/`):

- `npcap.rs`: Npcap's `wpcap.dll` loaded at run time from `System32\Npcap` (Basile runs without
  it and says so); every non-loopback interface opened **non-promiscuous** with the kernel filter
  `udp and (port 5055 or port 5056 or port 5058)`, so no other traffic reaches Basile;
  Ethernet/VLAN, NULL and raw IP links, IPv4 and IPv6.
- `photon.rs`: read-only Photon decoder (commands, reliable/unreliable, fragment reassembly,
  Protocol16 values). Bounds-checked, depth- and size-limited; encrypted payloads are counted and
  skipped. Albion's own codes are in parameter 252 (events) and 253 (operations).
- `runtime.rs`: opt-in setting `capture_enabled` (Paramètres → Capture réseau). While enabled,
  capture runs in the background and starts seeing data as soon as Albion talks; status counters
  and the most frequent event codes are shown. Development only: `BASILE_CAPTURE_LOG=<file>`
  records decoded messages as JSON lines to map event codes on real traffic.

Verified on real traffic (2026-12-09):

- Albion uses Photon **Protocol18**. Everything the client sends (operations) is **encrypted**;
  almost everything the server sends is readable (about 3 700 events per 30 s, under 0.5 %
  encrypted). A few server responses are readable, including `Join`.
- Mapped (`capture/albion.rs`): `Join` response (operation 2: character name, silver, gold, fame;
  money ×10 000), `UpdateMoney` (event 81), `NewEquipmentItem` (30) and `NewSimpleItem` (32: item
  number = `Index` of the catalogue, quantity, quality, the game's **estimated value per unit**
  ×10 000, absent for untradable items), `BankVaultInfo` (413: bank zone, tab ids and names),
  `AttachItemContainer` (99: owner, container id (1), **private container id (2) = the bank tab
  id listed by `BankVaultInfo`**, item object in each slot (3)). Verified in game on 2026-12-09:
  the container's own id never matches the tab; the private one does.
- Stored: purse (`game_character_state`), last content of each bank tab (`bank_tabs`), and one
  automatic net worth entry per day (purse + known bank value, `source = capture`). A manual
  entry of the same day replaces it (the automatic one is removed): one entry per day. The character must have a profile (matched by name); the purse
  is known from the first zone change after Basile starts.
- Also mapped: `CharacterEquipmentChanged` (event 90: object, then the item number in each slot,
  game order main hand, off hand, head, armour, shoes, bag, cape, mount, potion, food) and, in the
  `Join` response, the player's object (param 0), health (11/12) and energy (16/17). Stored with
  the character (migration 0007) and shown on the home page.
- **Not available**: the destiny board (no readable message seen when opening it); fame gains
  per event were not observed yet.
- **Visuals**: the render service serves items, spells and destiny nodes. It has **no character
  portrait** (the API gives an avatar name, no image) and its guild crest endpoint fails, while the
  API returns `Logo: null`: Basile draws its own guild emblem (monogram in a shield, stable colour)
  and says so in its tooltip; the character medallion shows the weapon in hand, or the initial.
- Without Npcap: an elevated companion (`--capture-helper`) reads a raw socket and forwards the
  server's datagrams over 127.0.0.1 with a one-time token; Basile itself is never elevated.

Requirements and limits:

- Same approach as the Albion Data Project client and AlbionOnline-StatisticsAnalysis: read the
  game's UDP traffic (Photon protocol) on this PC, never send or modify anything.
- Requires **Npcap**, installed by the user (driver, administrator rights once). Leave "Restrict
  Npcap driver's access to Administrators only" unchecked so Basile does not need to run as admin.
  The free Npcap licence does not allow bundling it in Basile's installer.
- Known limits: undocumented protocol whose codes change with game updates; only what crosses the
  network while Basile runs is seen; market order books are encrypted for some accounts.

## Item icons (official render service) — verified 2026-12-09

- **Endpoint**: `https://render.albiononline.com/v1/item/{UniqueName}.png?quality={1-5}&size={px}`.
  The developers moved the rendering of item, spell and destiny-board icons to this domain in 2020
  (official forum announcement, mirrored on community.stratics.com); it is widely used by
  community tools. Parameters are not formally documented: verified by hand.
- **Observed behaviour**: `200 image/png` (about 26 KB at 128 px), `404 application/json` for an
  unknown item, `Cache-Control: max-age=86400`. No rate-limit headers observed.
- **How Basile uses it** (`render.rs`, `icon_service.rs`):
  - requests go from Rust only, never from the webview: the UI loads
    `bnicon://localhost/<ItemId>?quality=<n>` (`http://bnicon.localhost/…` on Windows), a local
    scheme served from the disk cache (`%LOCALAPPDATA%\app.basile.desktop\icons`);
  - one download per item and quality, 128 px, at most 4 at a time, 50 ms apart; 429 handled
    like the other sources;
  - only PNG bodies are accepted (signature check, 512 KB maximum);
  - an unknown item is not asked again for an hour; after a network failure no request is made
    for a minute (offline: a neutral placeholder is shown, cached icons keep working);
  - the cache can be emptied in Paramètres → Diagnostic.
- **Terms**: game artwork © Sandbox Interactive, displayed for information as the publisher
  intends with this service; never redistributed with the installer.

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

Basile is an external information and preparation companion, **never a cheat tool**. Never: memory
reading, DLL/code injection, client modification, injected overlays, sending or forging packets,
bots, macros, automated game actions.

Data collection order (project owner decision, 2026-12-09), from preferred to last resort:

1. official APIs (Sandbox Interactive: gameinfo, render);
2. community APIs (Albion Online Data Project, ao-bin-dumps);
3. passive local observation of the player's own game: read-only capture of the game's network
   traffic on this PC, local files written by the game, screen reading. Opt-in, local only, nothing
   sent, modified or shared off the PC.

Point 3 goes beyond what Sandbox Interactive explicitly allows in its terms of service. A 2017
statement by its then technical lead, quoted by the Albion Data Project, accepts looking at and
analysing network traffic, and forbids modifying, manipulating or interfering with the game. The
owner accepts the remaining account risk for this personal tool, which is not meant to be shared.
