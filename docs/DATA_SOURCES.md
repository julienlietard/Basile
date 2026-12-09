# Data sources — Basile

## Status (phase 3)

| Source | Use | Status in app | Official? |
| --- | --- | --- | --- |
| Local SQLite | profiles, goals, settings, net worth, caches | Active | — |
| Albion Online Data Project (AODP) | market prices and history | Active (on user request) | **No — community** |
| ao-data/ao-bin-dumps (GitHub) | item catalogue (IDs, FR/EN names) | Active (downloaded on user request) | **No — community extraction of game files** |
| Albion Online render service (Sandbox Interactive) | item icons (PNG) | Active (when an item is shown, then cached) | **Yes — official** |
| Albion Online gameinfo API (Sandbox Interactive) | character: guild, alliance, lifetime fame | Active (automatic for the active profile, every 30 min at most) | **Yes — official** |
| Albion Online killboard (gameinfo `/events`, Sandbox Interactive) | meta PvP build statistics | Active (on user request, then hourly while Basile is open; can be turned off) | **Yes — official** |
| MetaBattle Albion wiki (MediaWiki API) | community build guides (PvE and PvP) | Active (downloaded on user request) | **No — community** |
| ao-data/ao-bin-dumps (GitHub): `cluster/world.json`, `worldsettings.json` | world zones, PvP rules, connections, map positions | Active (downloaded on user request) | **No — community extraction of game files** |
| Albion client settings on this PC (read-only) | names of the characters played here | Active (read when a screen needs it) | Local game files |
| Passive capture of the game's network traffic | silver, inventory, banks, loot, reputation | **In progress**: capture and decoding ready, game events not yet mapped (needs Npcap) | Local, unofficial |
| Official publisher data (other) | — | — | No official public market/catalogue API is used |

Basile contacts these services on user request: the catalogue is downloaded when the user clicks
"Télécharger le catalogue", prices/history when the user opens an item or clicks "Actualiser", an
icon the first time an item is displayed, the build guides on "Mettre à jour les guides". Two
automatic exceptions, both official: the active profile's character data (every
30 min at most) and, once the user has collected it, the killboard (hourly while Basile is open, can be turned off). Nothing about the user (profile,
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
- **Recipes** (phase 4, verified 2026-12-09): from the same `items.json`, every
  `craftingrequirements` (item and `enchantments/enchantment` levels): `craftresource`
  (`@uniquename`, `@count`, `@enchantmentlevel`, `@maxreturnamount = 0` → never returned),
  `@amountcrafted`, `@silver`, `@craftingfocus`. Ingredient ids follow the catalogue form
  (`T4_PLANKS_LEVEL1@1`). Recipes asking for a currency, gold or a faction standing are shop
  exchanges and left out; identical alternatives are merged. `@itemvalue` of resources gives the
  base of the station fee. Live file: 12 897 recipes for 9 355 items.
- **Not used**: `spells.json` (no display names) and `localization.json` (95 MB, served without
  compression) — so spells cannot be chosen in builds yet.

## Crafting figures (community, not official)

Shown as such in the simulator:
- Resource return rate = 1 − 1 / (1 + production bonus). Bonus: royal city 18 %, +40 % in a city
  specialised in that refining, +15 % in a city specialised in that crafted family, +59 % with focus.
- Station usage fee = item value × 0.1125 × (station price per 100 nutrition) / 100.
- Focus cost is the game's base value, before the player's specialisation reductions.
- Islands: the game publishes no reliable crop or animal yields; Basile records actual harvests
  and values them at the current best buy order (community prices) instead of estimating.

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

## World reference (ao-bin-dumps, game files) — verified 2026-12-09

- **Files**: `cluster/world.json` (about 20 MB: every cluster with `@id`, `@displayname`, `@type`,
  `@file`, `@worldmapposition`, `exits`) and `worldsettings.json` (zone type → PvP archetype:
  GREEN, YELLOW, RED, BLACK, CITY-…).
- **Kept**: the 414 zones drawn on the world map (tutorial island left out): name, PvP colour from
  the archetype, region (`ROY`/`OUT` in the file name; Outlands cities by their black city type,
  Caerleon being the only royal one), tier (`Tn` in the file name, none for cities), biome
  (`SW`, `FR`, `HL`, `MN`, `ST`), map position, number of static dungeon entrances. Links: the
  exits of type `Cluster` between two kept zones (all are listed on both sides), plus the portal
  between each royal city and the Outlands town named "<city> Portal" (Basile's reading of the
  game's names). 651 links on 2026-12-09.
- **Not kept**: the `distribution` blocks (T1 resources even in T7 zones: not a reliable source of
  what can be gathered), Roads of Avalon (they change all the time), dungeons themselves.
- **Routes**: Dijkstra on the links, one point per zone crossed and +1000 for each avoided zone
  (black, or red and black): a dangerous zone is crossed only when there is no other way, and the
  screen says so.
- The map is drawn by Basile from the positions (no game artwork). Favourite zones are user data
  (local table, in backups from version 5).

## Meta builds: official killboard — verified 2026-12-09

- **Endpoint**: `https://gameinfo-ams.albiononline.com/api/gameinfo/events?limit=51&offset=N`
  (Americas `gameinfo`, Asia `gameinfo-sgp`). `limit` is at most 51 and `offset` at most 1 000
  (`offset=2000` answers 400). About 1 MB per page, 60 KB gzipped; one page covers less than a
  minute of kills. High offsets sometimes return older kills (days old): kills are de-duplicated
  by `EventId`, so this only adds data.
- **Read**: `EventId`, `TimeStamp`, `numberOfParticipants`, and the equipment (`Type` of each
  slot) and `AverageItemPower` of the victim and of every participant (the killer when the list
  is empty). **Not kept**: names, guilds, alliances, inventories.
- **How Basile uses it** (`killboard.rs`, `meta_service.rs`): pages are read newest first, one per
  second, until a page holds only known kills or the offset limit; kills older than 30 days are
  deleted. A loadout is reduced to its six worn slots without tier or enchantment (the
  "signature"). Winners (participants) count a win, the victim a loss. Ranking: Wilson lower bound
  of the win rate (95 %), so small samples do not top the list. Known bias: in group fights,
  healers and supports are credited with many kills and rarely die; the screen says so and
  offers a group-size filter (1, 2–5, 6–20, 21+ attackers).
- The first manual collection turns on an hourly collection (active profile's server) while
  Basile is open; the switch is on the Meta builds page.

## Meta builds: MetaBattle wiki (community) — verified 2026-12-09

- **Endpoint**: `https://metabattle.com/albion/api.php` (standard MediaWiki API):
  `action=query&generator=embeddedin&geititle=Template:Build&geinamespace=0&geilimit=50`
  `&prop=revisions|categories|info&rvprop=content|timestamp&rvslots=main&inprop=url`, following
  `continue`. 107 guides on 2026-12-09 (27 PvE), last edited between 2024-05 and 2025-08.
- **Read**: the `{{Build equipment}}` template (item per slot, alternatives, spell names, all as
  English game names), categories (activity and role), last edit date and page address. The
  guides' prose is **not** copied: Basile links to the page ("Lire le guide").
- Item names are matched to the catalogue (`name_en`, case-insensitive, lowest enchantment) when
  read, so a catalogue update fixes unknown names. Guides not edited for 180 days are flagged.
- Community content, labelled as such. No public API was found for other build sites (Albion
  Free Market only has a private backend for its own website; Murder Ledger none): not used.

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
