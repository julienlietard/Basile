/**
 * In-memory stand-in for the Rust backend, plugged in through Tauri's official
 * `mockIPC`. It reproduces the observable rules the UI relies on (first profile
 * becomes active, cascade delete, status timestamps). Rust tests cover the real ones.
 */
import { mockIPC } from "@tauri-apps/api/mocks";
import type {
  ActivityGuide,
  AppSettings,
  GuideInput,
  Build,
  BuildCost,
  BuildInput,
  CatalogItem,
  CharacterSnapshot,
  AutoBackup,
  CharacterStats,
  CraftingView,
  HarvestInput,
  IslandInput,
  IslandView,
  GameOverview,
  GameSession,
  DashboardWidget,
  DataSource,
  Goal,
  GoalInput,
  GoalStatus,
  ItemHistory,
  ItemPrices,
  ItemSearch,
  MarketPrice,
  MetaBuildDetail,
  MetaGuide,
  MetaGuidesView,
  MetaPvpView,
  Route,
  WorldView,
  ZoneFavorite,
  NetWorthEntry,
  NetWorthInput,
  NewTrackInput,
  Profile,
  ProfileInput,
  ProgressionTrack,
  Region,
  SettingsPatch,
  TrackInput,
  EntryInput,
  WidgetLayoutEntry,
} from "@/core/contracts";

export interface FakeState {
  profiles: Profile[];
  goals: Goal[];
  settings: AppSettings;
  widgets: DashboardWidget[];
  dataSources: DataSource[];
  catalog: CatalogItem[];
  catalogImportedAt: string | null;
  /** Prices returned by the next `refresh_prices` call, or an error payload to throw. */
  remotePrices: MarketPrice[] | { code: string; message: string; retryAfterSecs?: number };
  /** Per item, for the calls that refresh several items at once. */
  remotePricesByItem: Record<string, MarketPrice[]>;
  /** Recipes by item id (the catalogue "has recipes" when this is not empty). */
  crafting: Record<string, CraftingView>;
  islands: IslandView[];
  prices: Record<string, ItemPrices>;
  history: Record<string, ItemHistory>;
  netWorth: NetWorthEntry[];
  builds: Build[];
  /** Prices served by `refresh_build_cost`, per item id, or an error payload to throw. */
  remoteBuildPrices:
    Record<string, MarketPrice[]> | { code: string; message: string; retryAfterSecs?: number };
  tracks: ProgressionTrack[];
  /** Names found in the game's local settings. */
  detected: string[];
  /** Characters the capture saw playing without a profile, with when. */
  seenInGame: Record<string, string>;
  autoBackups: AutoBackup[];
  /** Killboard statistics served as they are (a search keeps the builds whose key contains it). */
  metaPvp: MetaPvpView;
  metaDetail: MetaBuildDetail | null;
  /** New kills the next collection reports. */
  metaNewKills: number;
  metaGuides: MetaGuidesView;
  /** Guides the next refresh downloads. */
  remoteGuides: MetaGuide[];
  world: WorldView;
  guides: ActivityGuide[];
  /** What the next import downloads (`null`: the download fails). */
  remoteWorld: Omit<WorldView, "favorites" | "importedAt"> | null;
  /** Routes by "from>to>avoid"; absent: not connected. */
  routes: Record<string, Route>;
  /** What the official API returns for a character name, or an error payload to throw. */
  officialCharacters: Record<string, CharacterStats & { guildName?: string | null }>;
  officialError: { code: string; message: string } | null;
  snapshots: Record<string, CharacterSnapshot[]>;
  npcapAvailable: boolean;
  gameOverview: GameOverview | null;
  gameSessions: GameSession[];
  calls: { cmd: string; args: unknown }[];
}

const NOW = "2026-12-08T10:00:00.000Z";
let seq = 0;
const id = () => `id-${++seq}`;

export function makeProfile(overrides: Partial<Profile> = {}): Profile {
  return {
    id: id(),
    characterName: "Basilus",
    region: "europe",
    externalCharacterId: null,
    guildName: null,
    notes: null,
    dataOrigin: "manual",
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

export function makeGoal(profileId: string, overrides: Partial<Goal> = {}): Goal {
  return {
    id: id(),
    profileId,
    title: "Atteindre la maîtrise T8",
    description: null,
    category: "progression",
    status: "active",
    progressCurrent: null,
    progressTarget: null,
    dueDate: null,
    createdAt: NOW,
    updatedAt: NOW,
    completedAt: null,
    ...overrides,
  };
}

export function makeSettings(overrides: Partial<AppSettings> = {}): AppSettings {
  return {
    language: "fr-FR",
    defaultRegion: "europe",
    activeProfileId: null,
    marketFees: { premium: true, salesTaxPremiumPct: 4, salesTaxStandardPct: 8, setupFeePct: 2.5 },
    captureEnabled: false,
    ...overrides,
  };
}

export function installFakeBackend(initial: Partial<FakeState> = {}): FakeState {
  const state: FakeState = {
    profiles: [],
    goals: [],
    settings: makeSettings(),
    widgets: [
      { key: "profile", position: 0, enabled: true },
      { key: "session", position: 1, enabled: true },
      { key: "goals", position: 2, enabled: true },
      { key: "shortcuts", position: 3, enabled: true },
      { key: "data_sources", position: 4, enabled: true },
    ],
    dataSources: [
      {
        id: "albion_data_project",
        kind: "market_prices",
        homepageUrl: "https://www.albion-online-data.com/",
        status: "enabled",
        isOfficial: false,
        lastSuccessAt: null,
        lastError: null,
        lastSync: null,
      },
    ],
    catalog: [],
    catalogImportedAt: null,
    remotePrices: [],
    remotePricesByItem: {},
    crafting: {},
    islands: [],
    prices: {},
    history: {},
    netWorth: [],
    builds: [],
    remoteBuildPrices: {},
    tracks: [],
    detected: [],
    seenInGame: {},
    autoBackups: [],
    metaPvp: {
      builds: [],
      killCount: 0,
      oldestAt: null,
      newestAt: null,
      lastCollectedAt: null,
      autoCollect: false,
    },
    metaDetail: null,
    metaNewKills: 0,
    metaGuides: { guides: [], fetchedAt: null },
    remoteGuides: [],
    world: { zones: [], links: [], favorites: [], importedAt: null },
    guides: [],
    remoteWorld: null,
    routes: {},
    officialCharacters: {},
    officialError: null,
    snapshots: {},
    npcapAvailable: false,
    gameOverview: null,
    gameSessions: [],
    calls: [],
    ...initial,
  };

  mockIPC(
    (cmd, payload) => {
      const args = (payload ?? {}) as Record<string, unknown>;
      state.calls.push({ cmd, args });
      switch (cmd) {
        case "list_profiles":
          return [...state.profiles];
        case "create_profile": {
          const p = makeProfile({ ...(args.input as ProfileInput) });
          state.profiles.push(p);
          if (!state.settings.activeProfileId) state.settings.activeProfileId = p.id;
          return p;
        }
        case "update_profile": {
          const i = state.profiles.findIndex((p) => p.id === args.id);
          if (i < 0) throw { code: "not_found", message: "profile not found" };
          const updated = { ...state.profiles[i]!, ...(args.input as ProfileInput) };
          state.profiles[i] = updated;
          return updated;
        }
        case "delete_profile":
          state.profiles = state.profiles.filter((p) => p.id !== args.id);
          state.goals = state.goals.filter((g) => g.profileId !== args.id);
          if (state.settings.activeProfileId === args.id)
            state.settings.activeProfileId = state.profiles[0]?.id ?? null;
          return null;
        case "get_settings":
          return { ...state.settings };
        case "update_settings":
          state.settings = { ...state.settings, ...(args.patch as SettingsPatch) };
          return { ...state.settings };
        case "set_active_profile":
          state.settings.activeProfileId = args.profileId as string | null;
          return { ...state.settings };
        case "list_goals":
          return state.goals.filter((g) => g.profileId === args.profileId);
        case "create_goal": {
          const input = args.input as GoalInput;
          const g = makeGoal(args.profileId as string, {
            ...input,
            progressCurrent:
              input.progressTarget !== null && input.progressCurrent === null
                ? 0
                : input.progressCurrent,
          });
          state.goals.push(g);
          return g;
        }
        case "update_goal": {
          const i = state.goals.findIndex((g) => g.id === args.id);
          const updated = { ...state.goals[i]!, ...(args.input as GoalInput) };
          state.goals[i] = updated;
          return updated;
        }
        case "set_goal_status": {
          const i = state.goals.findIndex((g) => g.id === args.id);
          const status = args.status as GoalStatus;
          const updated = {
            ...state.goals[i]!,
            status,
            completedAt: status === "completed" ? NOW : null,
          };
          state.goals[i] = updated;
          return updated;
        }
        case "delete_goal":
          state.goals = state.goals.filter((g) => g.id !== args.id);
          return null;
        case "get_dashboard_widgets":
          return [...state.widgets];
        case "save_dashboard_layout":
          state.widgets = (args.layout as WidgetLayoutEntry[]).map((w, position) => ({
            ...w,
            position,
          }));
          return [...state.widgets];
        case "list_data_sources":
          return [...state.dataSources];
        case "list_auto_backups":
          return state.autoBackups;
        case "get_meta_pvp": {
          const query = args.query as { search: string | null };
          const word = query.search?.toUpperCase();
          return {
            ...state.metaPvp,
            builds: word
              ? state.metaPvp.builds.filter((b) => b.key.includes(word))
              : state.metaPvp.builds,
          };
        }
        case "get_meta_build_detail":
          return (
            state.metaDetail ?? {
              key: args.key,
              sizes: [],
              foods: [],
              potions: [],
              mounts: [],
              sets: [],
            }
          );
        case "collect_meta_pvp":
          state.metaPvp = {
            ...state.metaPvp,
            killCount: state.metaPvp.killCount + state.metaNewKills,
            lastCollectedAt: NOW,
            autoCollect: true,
          };
          return { newKills: state.metaNewKills, killCount: state.metaPvp.killCount };
        case "set_meta_auto_collect":
          state.metaPvp = { ...state.metaPvp, autoCollect: args.enabled as boolean };
          return null;
        case "get_world":
          return state.world;
        case "import_world":
          if (!state.remoteWorld) throw { code: "network", message: "offline" };
          state.world = { ...state.world, ...state.remoteWorld, importedAt: NOW };
          return state.world;
        case "plan_route":
          return (
            state.routes[`${String(args.from)}>${String(args.to)}>${String(args.avoid)}`] ?? null
          );
        case "save_zone_favorite": {
          const input = args.input as { zoneId: string; note: string };
          const old = state.world.favorites.find((f) => f.zoneId === input.zoneId);
          const saved: ZoneFavorite = { ...input, createdAt: old?.createdAt ?? NOW };
          state.world = {
            ...state.world,
            favorites: [...state.world.favorites.filter((f) => f.zoneId !== input.zoneId), saved],
          };
          return saved;
        }
        case "delete_zone_favorite":
          state.world = {
            ...state.world,
            favorites: state.world.favorites.filter((f) => f.zoneId !== args.zoneId),
          };
          return null;
        case "get_meta_guides":
          return state.metaGuides;
        case "refresh_meta_guides":
          state.metaGuides = { guides: state.remoteGuides, fetchedAt: NOW };
          return state.metaGuides;
        case "restore_auto_backup": {
          const b = state.autoBackups.find((x) => x.fileName === args.fileName);
          if (!b) throw { code: "not_found", message: "backup not found" };
          return {
            profiles: state.profiles.length,
            goals: 0,
            netWorthEntries: 0,
            builds: 0,
            progressionTracks: 0,
            islands: 0,
            guides: 0,
          };
        }
        case "detect_local_characters":
          return [
            ...Object.keys(state.seenInGame),
            ...state.detected.filter((n) => !(n in state.seenInGame)),
          ].map((name) => ({
            seenInGameAt: state.seenInGame[name] ?? null,
            name,
            profileId:
              state.profiles.find((p) => p.characterName.toLowerCase() === name.toLowerCase())
                ?.id ?? null,
          }));
        case "get_character_overview":
          return characterOverview(state, args.profileId as string);
        case "sync_character": {
          const profile = state.profiles.find((p) => p.id === args.profileId);
          if (!profile) throw { code: "not_found", message: "profile not found" };
          if (state.officialError) throw state.officialError;
          const official = state.officialCharacters[profile.characterName];
          if (!official) throw { code: "not_found", message: "game_character not found" };
          const { guildName = null, ...stats } = official;
          const list = state.snapshots[profile.id] ?? [];
          list.push({
            id: id(),
            profileId: profile.id,
            gameId: `game-${profile.characterName}`,
            provider: "albion_gameinfo",
            guildName,
            allianceName: null,
            stats,
            sourceTime: NOW,
            retrievedAt: new Date().toISOString(),
          });
          state.snapshots[profile.id] = list;
          state.profiles = state.profiles.map((p) =>
            p.id === profile.id
              ? {
                  ...p,
                  externalCharacterId: `game-${profile.characterName}`,
                  guildName,
                  dataOrigin: "albion_gameinfo",
                }
              : p,
          );
          return characterOverview(state, profile.id);
        }
        case "list_game_sessions":
          return state.gameSessions;
        case "get_game_overview":
          return (
            state.gameOverview ?? {
              profileId: args.profileId as string,
              character: null,
              equipment: null,
              banks: [],
              guildBanks: [],
              bankValue: 0,
              bankUnknownItems: 0,
            }
          );
        case "get_capture_status":
          return {
            available: state.npcapAvailable,
            running: state.settings.captureEnabled,
            mode: !state.settings.captureEnabled
              ? null
              : state.npcapAvailable
                ? "npcap"
                : "elevated",
            devices: state.settings.captureEnabled && state.npcapAvailable ? ["Ethernet"] : [],
            packets: 0,
            messages: 0,
            encrypted: 0,
            dropped: 0,
            lastPacketAt: null,
            error: null,
            errorCode: null,
            topEvents: [],
            topOperations: [],
          };
        case "get_icon_cache_stats":
          return { files: 0, bytes: 0 };
        case "clear_icon_cache":
          return { files: 0, bytes: 0 };
        case "get_system_info":
          return {
            appVersion: "0.1.0",
            dataDir: "C:\\data",
            databasePath: "C:\\data\\basile.db",
            logDir: "C:\\logs",
            iconCacheDir: "C:\\cache\\icons",
          };
        case "get_catalog_status":
          return catalogStatus(state);
        case "import_catalog":
          // A real import brings slots: an empty or pre-slots catalogue becomes the sample one.
          if (!state.catalog.some((i) => i.slot !== null)) state.catalog = sampleCatalog();
          state.catalogImportedAt = NOW;
          return catalogStatus(state);
        case "search_items": {
          const q = args.query as ItemSearch;
          const words = q.text.toLowerCase().split(/\s+/).filter(Boolean);
          const seen = new Set<string>();
          return state.catalog.filter((i) => {
            const text = `${i.nameFr ?? ""} ${i.nameEn ?? ""} ${i.itemId}`.toLowerCase();
            const ok =
              words.every((w) => text.includes(w)) &&
              (q.tier == null || i.tier === q.tier) &&
              (q.enchantment == null || i.enchantment === q.enchantment) &&
              (q.slot == null || i.slot === q.slot) &&
              !seen.has(i.baseId);
            if (ok) seen.add(i.baseId);
            return ok;
          });
        }
        case "get_item": {
          const item = state.catalog.find((i) => i.itemId === args.itemId);
          if (!item) throw { code: "not_found", message: "item not found" };
          return { item, variants: state.catalog.filter((i) => i.baseId === item.baseId) };
        }
        case "get_cached_prices": {
          const key = `${String(args.region)}:${String(args.itemId)}`;
          return (
            state.prices[key] ?? {
              itemId: args.itemId as string,
              region: args.region as Region,
              prices: [],
            }
          );
        }
        case "refresh_prices": {
          if (!Array.isArray(state.remotePrices)) throw state.remotePrices;
          const key = `${String(args.region)}:${String(args.itemId)}`;
          const result: ItemPrices = {
            itemId: args.itemId as string,
            region: args.region as Region,
            prices: state.remotePrices,
          };
          state.prices[key] = result;
          return result;
        }
        case "list_islands":
          return state.islands.filter((i) => i.profileId === args.profileId);
        case "create_island":
        case "update_island": {
          const input = args.input as IslandInput;
          const existing = state.islands.find((i) => i.id === args.id);
          const plots = input.plots.map((p, n) => ({
            ...p,
            id: p.id ?? `plot-${state.islands.length}-${n}-${Date.now()}`,
            crop: state.catalog.find((c) => c.itemId === p.cropItemId) ?? null,
          }));
          const island: IslandView = {
            id: existing?.id ?? `island-${state.islands.length + 1}`,
            profileId: existing?.profileId ?? (args.profileId as string),
            name: input.name.trim(),
            kind: input.kind,
            level: input.level,
            notes: input.notes,
            plots,
            harvests: (existing?.harvests ?? []).map((h) =>
              plots.some((p) => p.id === h.plotId) ? h : { ...h, plotId: null },
            ),
            createdAt: existing?.createdAt ?? NOW,
            updatedAt: NOW,
          };
          state.islands = existing
            ? state.islands.map((i) => (i.id === existing.id ? island : i))
            : [...state.islands, island];
          return island;
        }
        case "delete_island":
          state.islands = state.islands.filter((i) => i.id !== args.id);
          return null;
        case "add_harvest": {
          const input = args.input as HarvestInput;
          const island = state.islands.find((i) => i.id === args.islandId);
          if (!island) throw { code: "not_found", message: "island not found" };
          island.harvests = [
            {
              id: `harvest-${island.harvests.length + 1}`,
              islandId: island.id,
              plotId: input.plotId,
              harvestedOn: input.harvestedOn,
              itemId: input.itemId,
              quantity: input.quantity,
              createdAt: NOW,
              item: state.catalog.find((c) => c.itemId === input.itemId) ?? null,
            },
            ...island.harvests,
          ];
          return island;
        }
        case "delete_harvest":
          for (const i of state.islands) i.harvests = i.harvests.filter((h) => h.id !== args.id);
          return null;
        case "get_crafting": {
          const view = state.crafting[args.itemId as string];
          if (!view) throw { code: "not_found", message: "item not found" };
          return view;
        }
        case "get_cached_prices_many":
          return (args.itemIds as string[]).map(
            (itemId) =>
              state.prices[`${String(args.region)}:${itemId}`] ?? {
                itemId,
                region: args.region as Region,
                prices: [],
              },
          );
        case "refresh_prices_for":
          return (args.itemIds as string[]).map((itemId) => {
            const result: ItemPrices = {
              itemId,
              region: args.region as Region,
              prices: state.remotePricesByItem[itemId] ?? [],
            };
            state.prices[`${String(args.region)}:${itemId}`] = result;
            return result;
          });
        case "get_cached_history":
        case "refresh_history": {
          const key = `${String(args.region)}:${String(args.itemId)}:${String(args.quality)}`;
          const cached = state.history[key];
          if (cached) return cached;
          const empty: ItemHistory = {
            itemId: args.itemId as string,
            region: args.region as Region,
            quality: args.quality as number,
            timeScale: "24",
            series: [],
            retrievedAt: cmd === "refresh_history" ? NOW : null,
          };
          if (cmd === "refresh_history") state.history[key] = empty;
          return empty;
        }
        case "list_net_worth":
          return state.netWorth
            .filter((e) => e.profileId === args.profileId)
            .sort((a, b) => a.recordedOn.localeCompare(b.recordedOn));
        case "create_net_worth": {
          const entry: NetWorthEntry = {
            id: id(),
            profileId: args.profileId as string,
            ...(args.input as NetWorthInput),
            source: "manual",
            createdAt: NOW,
            updatedAt: NOW,
          };
          state.netWorth.push(entry);
          return entry;
        }
        case "update_net_worth": {
          const i = state.netWorth.findIndex((e) => e.id === args.id);
          if (i < 0) throw { code: "not_found", message: "entry not found" };
          const updated = { ...state.netWorth[i]!, ...(args.input as NetWorthInput) };
          state.netWorth[i] = updated;
          return updated;
        }
        case "delete_net_worth":
          state.netWorth = state.netWorth.filter((e) => e.id !== args.id);
          return null;
        case "list_guides":
          return [...state.guides].sort(
            (a, b) =>
              Number(b.favorite) - Number(a.favorite) || b.updatedAt.localeCompare(a.updatedAt),
          );
        case "get_guide":
          return findGuide(state, args.id);
        case "create_guide": {
          const guide = guideFrom(state, args.input as GuideInput, {
            id: id(),
            favorite: false,
            createdAt: NOW,
          });
          state.guides.push(guide);
          return guide;
        }
        case "update_guide": {
          const old = findGuide(state, args.id);
          const updated = guideFrom(state, args.input as GuideInput, old);
          state.guides = state.guides.map((g) => (g.id === old.id ? updated : g));
          return updated;
        }
        case "set_guide_favorite": {
          const g = findGuide(state, args.id);
          g.favorite = args.favorite as boolean;
          return { ...g };
        }
        case "set_guide_verified": {
          const g = findGuide(state, args.id);
          g.verifiedOn = (args.verifiedOn as string | null) ?? null;
          return { ...g };
        }
        case "delete_guide":
          findGuide(state, args.id);
          state.guides = state.guides.filter((g) => g.id !== args.id);
          return null;
        case "list_builds":
          return [...state.builds]
            .map((b) => withItems(state, b))
            .sort(
              (a, b) =>
                Number(b.favorite) - Number(a.favorite) || b.updatedAt.localeCompare(a.updatedAt),
            );
        case "get_build":
          return withItems(state, findBuild(state, args.id));
        case "create_build": {
          const build = buildFrom(args.input as BuildInput, { id: id(), favorite: false });
          state.builds.push(build);
          return withItems(state, build);
        }
        case "update_build": {
          const old = findBuild(state, args.id);
          const updated = buildFrom(args.input as BuildInput, old, nextTime());
          state.builds = state.builds.map((b) => (b.id === old.id ? updated : b));
          return withItems(state, updated);
        }
        case "duplicate_build": {
          const source = findBuild(state, args.id);
          const copy = { ...source, id: id(), name: args.name as string, favorite: false };
          state.builds.push(copy);
          return withItems(state, copy);
        }
        case "set_build_favorite": {
          const b = findBuild(state, args.id);
          b.favorite = args.favorite as boolean;
          return withItems(state, b);
        }
        case "delete_build":
          findBuild(state, args.id);
          state.builds = state.builds.filter((b) => b.id !== args.id);
          return null;
        case "get_build_cost":
          return estimate(state, findBuild(state, args.id), args.region as Region);
        case "refresh_build_cost": {
          const build = findBuild(state, args.id);
          const remote = state.remoteBuildPrices;
          if ("code" in remote && typeof remote.code === "string") throw remote;
          const byItem = remote as Record<string, MarketPrice[]>;
          for (const s of build.slots) {
            const found = byItem[s.itemId];
            if (found) {
              state.prices[`${String(args.region)}:${s.itemId}`] = {
                itemId: s.itemId,
                region: args.region as Region,
                prices: found,
              };
            }
          }
          return estimate(state, build, args.region as Region);
        }
        case "list_progression":
          return state.tracks.filter((t) => t.profileId === args.profileId);
        case "create_progression_track": {
          const input = args.input as NewTrackInput;
          const trackId = id();
          const track: ProgressionTrack = {
            id: trackId,
            profileId: args.profileId as string,
            name: input.name.trim(),
            kind: input.kind,
            targetLevel: input.targetLevel,
            notes: input.notes,
            entries: input.initial ? [entryFrom(trackId, input.initial)] : [],
            createdAt: NOW,
            updatedAt: NOW,
          };
          state.tracks.push(track);
          return track;
        }
        case "update_progression_track": {
          const t = findTrack(state, args.id);
          Object.assign(t, args.input as TrackInput);
          return t;
        }
        case "delete_progression_track":
          findTrack(state, args.id);
          state.tracks = state.tracks.filter((t) => t.id !== args.id);
          return null;
        case "add_progression_entry": {
          const t = findTrack(state, args.trackId);
          t.entries = [...t.entries, entryFrom(t.id, args.input as EntryInput)].sort((a, b) =>
            a.recordedOn.localeCompare(b.recordedOn),
          );
          return t;
        }
        case "delete_progression_entry": {
          const t = state.tracks.find((x) => x.entries.some((e) => e.id === args.id));
          if (!t) throw { code: "not_found", message: "entry not found" };
          t.entries = t.entries.filter((e) => e.id !== args.id);
          return t;
        }
        default:
          throw { code: "unknown", message: `unmocked command ${cmd}` };
      }
    },
    { shouldMockEvents: true },
  );

  return state;
}

function characterOverview(state: FakeState, profileId: string) {
  const snapshots = state.snapshots[profileId] ?? [];
  return {
    profileId,
    gameId: snapshots.at(-1)?.gameId ?? null,
    snapshots,
    syncedAt: snapshots.at(-1)?.retrievedAt ?? null,
  };
}

export function makeStats(overrides: Partial<CharacterStats> = {}): CharacterStats {
  return {
    killFame: null,
    deathFame: null,
    fameRatio: null,
    pveTotal: null,
    pveRoyal: null,
    pveOutlands: null,
    pveAvalon: null,
    pveHellgate: null,
    pveCorrupted: null,
    pveMists: null,
    gatheringTotal: null,
    gatheringFiber: null,
    gatheringHide: null,
    gatheringOre: null,
    gatheringRock: null,
    gatheringWood: null,
    craftingTotal: null,
    fishingFame: null,
    farmingFame: null,
    crystalLeague: null,
    ...overrides,
  };
}

let clock = 0;
/** Strictly increasing timestamps, so "most recently updated" is deterministic. */
function nextTime(): string {
  clock += 1;
  return new Date(Date.parse(NOW) + clock * 1000).toISOString();
}

function findGuide(state: FakeState, guideId: unknown): ActivityGuide {
  const g = state.guides.find((x) => x.id === guideId);
  if (!g) throw { code: "not_found", message: "guide not found" };
  return g;
}

/** Same normalisation as the backend: trimmed text, blanks as null, unknown builds dropped. */
function guideFrom(
  state: FakeState,
  input: GuideInput,
  base: Pick<ActivityGuide, "id" | "favorite" | "createdAt">,
): ActivityGuide {
  const text = (v: string | null) => (v && v.trim() ? v.trim() : null);
  if (!input.title.trim()) throw { code: "validation", message: "title: required" };
  return {
    id: base.id,
    favorite: base.favorite,
    createdAt: base.createdAt,
    updatedAt: nextTime(),
    title: input.title.trim(),
    activity: input.activity,
    summary: text(input.summary),
    body: text(input.body),
    checklist: input.checklist,
    tags: input.tags,
    buildIds: input.buildIds.filter((b) => state.builds.some((x) => x.id === b)),
    zoneIds: input.zoneIds,
    source: text(input.source),
    verifiedOn: input.verifiedOn,
  };
}

function findBuild(state: FakeState, buildId: unknown): Build {
  const b = state.builds.find((x) => x.id === buildId);
  if (!b) throw { code: "not_found", message: "build not found" };
  return b;
}

function findTrack(state: FakeState, trackId: unknown): ProgressionTrack {
  const t = state.tracks.find((x) => x.id === trackId);
  if (!t) throw { code: "not_found", message: "track not found" };
  return t;
}

function entryFrom(trackId: string, input: EntryInput) {
  return { id: id(), trackId, ...input, createdAt: NOW };
}

function buildFrom(
  input: BuildInput,
  base: Pick<Build, "id" | "favorite"> & Partial<Build>,
  updatedAt = nextTime(),
): Build {
  return {
    id: base.id,
    favorite: base.favorite,
    name: input.name.trim(),
    content: input.content,
    groupSize: input.groupSize,
    notes: input.notes,
    tags: input.tags,
    slots: [...input.slots],
    createdAt: base.createdAt ?? updatedAt,
    updatedAt,
  };
}

function withItems(state: FakeState, b: Build): Build {
  return {
    ...b,
    slots: b.slots.map((s) => {
      const base = { slot: s.slot, itemId: s.itemId, quality: s.quality };
      const item = state.catalog.find((i) => i.itemId === s.itemId);
      return item ? { ...base, item } : base;
    }),
  };
}

/** Same rule as the Rust estimate: cheapest sell order of equal or better quality, no BM. */
function estimate(state: FakeState, build: Build, region: Region): BuildCost {
  let retrievedAt: string | null = null;
  const lines = build.slots.map((s) => {
    const offers = state.prices[`${region}:${s.itemId}`]?.prices ?? [];
    for (const p of offers)
      if (!retrievedAt || p.retrievedAt > retrievedAt) retrievedAt = p.retrievedAt;
    const best = offers
      .filter(
        (p) => p.location !== "black_market" && p.quality >= s.quality && p.sellPriceMin !== null,
      )
      .sort((a, b) => (a.sellPriceMin ?? 0) - (b.sellPriceMin ?? 0))[0];
    return {
      slot: s.slot,
      itemId: s.itemId,
      quality: s.quality,
      unitPrice: best?.sellPriceMin ?? null,
      location: best?.location ?? null,
      offerQuality: best?.quality ?? null,
      observedAt: best?.sellPriceMinAt ?? null,
    };
  });
  const observed = lines
    .map((l) => l.observedAt)
    .filter((d): d is string => d !== null)
    .sort();
  return {
    buildId: build.id,
    region,
    lines,
    knownTotal: lines.reduce((sum, l) => sum + (l.unitPrice ?? 0), 0),
    missing: lines.filter((l) => l.unitPrice === null).length,
    oldestObservedAt: observed[0] ?? null,
    retrievedAt,
  };
}

function catalogStatus(state: FakeState) {
  return {
    itemCount: state.catalog.length,
    equipmentCount: state.catalog.filter((i) => i.slot !== null).length,
    indexedCount: state.catalog.filter((i) => i.gameIndex !== null).length,
    recipeCount: Object.keys(state.crafting).length,
    importedAt: state.catalog.length > 0 ? state.catalogImportedAt : null,
    sourceUrl: "https://raw.githubusercontent.com/ao-data/ao-bin-dumps/master/formatted/items.json",
  };
}

export function sampleCatalog(): CatalogItem[] {
  const bag = (enchantment: number): CatalogItem => ({
    itemId: enchantment ? `T4_BAG@${enchantment}` : "T4_BAG",
    baseId: "T4_BAG",
    tier: 4,
    enchantment,
    nameEn: "Adept's Bag",
    nameFr: "Sac de l'adepte",
    slot: "bag",
    twoHanded: false,
    itemPower: 700 + enchantment * 100,
    gameIndex: null,
  });
  return [
    bag(0),
    bag(1),
    {
      itemId: "T8_2H_BOW@3",
      baseId: "T8_2H_BOW",
      tier: 8,
      enchantment: 3,
      nameEn: "Elder's Bow",
      nameFr: "Arc du sage",
      slot: "main_hand",
      twoHanded: true,
      itemPower: 1400,
      gameIndex: null,
    },
  ];
}

/** The sample catalogue plus enough equipment to compose builds. */
export function equipmentCatalog(): CatalogItem[] {
  const item = (
    itemId: string,
    slot: CatalogItem["slot"],
    nameFr: string,
    nameEn: string,
    itemPower: number | null = 700,
  ): CatalogItem => ({
    itemId,
    baseId: itemId,
    tier: 4,
    enchantment: 0,
    nameEn,
    nameFr,
    slot,
    twoHanded: false,
    itemPower,
    gameIndex: null,
  });
  return [
    ...sampleCatalog(),
    item("T4_MAIN_SWORD", "main_hand", "Épée large de l'adepte", "Adept's Broadsword"),
    item("T4_OFF_SHIELD", "off_hand", "Bouclier de l'adepte", "Adept's Shield"),
    item("T4_HEAD_PLATE_SET1", "head", "Casque de soldat de l'adepte", "Adept's Soldier Helmet"),
    item("T4_CAPE", "cape", "Cape de l'adepte", "Adept's Cape"),
    item("T4_POTION_HEAL", "potion", "Potion de soin", "Healing Potion", null),
  ];
}

export function makeBuild(overrides: Partial<Build> = {}): Build {
  return {
    id: id(),
    name: "Épée bouclier",
    content: "pve",
    groupSize: "solo",
    notes: null,
    favorite: false,
    tags: [],
    slots: [
      { slot: "main_hand", itemId: "T4_MAIN_SWORD", quality: 1 },
      { slot: "off_hand", itemId: "T4_OFF_SHIELD", quality: 1 },
    ],
    createdAt: NOW,
    updatedAt: NOW,
    ...overrides,
  };
}

export function makePrice(overrides: Partial<MarketPrice> = {}): MarketPrice {
  return {
    location: "caerleon",
    quality: 1,
    sellPriceMin: null,
    sellPriceMinAt: null,
    sellPriceMax: null,
    sellPriceMaxAt: null,
    buyPriceMin: null,
    buyPriceMinAt: null,
    buyPriceMax: null,
    buyPriceMaxAt: null,
    provider: "albion_data_project",
    retrievedAt: new Date().toISOString(),
    ...overrides,
  };
}
