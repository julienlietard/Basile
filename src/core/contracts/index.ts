/**
 * IPC contracts — mirror the Rust DTOs (serde camelCase). Keep in sync with
 * `src-tauri/src/domain/*`. `null` always means "unknown / not provided".
 */

export const REGIONS = ["europe", "americas", "asia"] as const;
export type Region = (typeof REGIONS)[number];

export const LANGUAGES = ["fr-FR", "en-GB"] as const;
export type Language = (typeof LANGUAGES)[number];

export interface Profile {
  id: string;
  characterName: string;
  region: Region;
  externalCharacterId: string | null;
  guildName: string | null;
  notes: string | null;
  dataOrigin: string;
  createdAt: string;
  updatedAt: string;
}

export interface ProfileInput {
  characterName: string;
  region: Region;
  externalCharacterId: string | null;
  guildName: string | null;
  notes: string | null;
}

export const GOAL_CATEGORIES = [
  "economy",
  "combat",
  "gathering",
  "crafting",
  "progression",
  "exploration",
  "other",
] as const;
export type GoalCategory = (typeof GOAL_CATEGORIES)[number];

export type GoalStatus = "active" | "completed";

export interface Goal {
  id: string;
  profileId: string;
  title: string;
  description: string | null;
  category: GoalCategory;
  status: GoalStatus;
  progressCurrent: number | null;
  progressTarget: number | null;
  /** Calendar date `YYYY-MM-DD`. */
  dueDate: string | null;
  createdAt: string;
  updatedAt: string;
  completedAt: string | null;
}

export interface GoalInput {
  title: string;
  description: string | null;
  category: GoalCategory;
  progressCurrent: number | null;
  progressTarget: number | null;
  dueDate: string | null;
}

/** Market fees in percent, user configurable (defaults come from community guides). */
export interface MarketFees {
  premium: boolean;
  salesTaxPremiumPct: number;
  salesTaxStandardPct: number;
  setupFeePct: number;
}

export interface AppSettings {
  language: Language | null;
  defaultRegion: Region;
  activeProfileId: string | null;
  marketFees: MarketFees;
  /** Passive observation of the game's traffic (opt-in). */
  captureEnabled: boolean;
}

export interface SettingsPatch {
  language?: Language;
  defaultRegion?: Region;
  marketFees?: MarketFees;
  captureEnabled?: boolean;
}

export interface CodeCount {
  code: number;
  count: number;
}

export interface CaptureStatus {
  /** Npcap is installed and loadable. */
  available: boolean;
  running: boolean;
  /** `npcap` (driver) or `elevated` (companion with administrator rights). */
  mode: "npcap" | "elevated" | null;
  devices: string[];
  packets: number;
  messages: number;
  encrypted: number;
  dropped: number;
  lastPacketAt: string | null;
  error: string | null;
  errorCode: "declined" | "failed" | null;
  topEvents: CodeCount[];
  topOperations: CodeCount[];
}

export const WIDGET_KEYS = ["profile", "session", "goals", "shortcuts", "data_sources"] as const;
export type WidgetKey = (typeof WIDGET_KEYS)[number];

export interface DashboardWidget {
  key: WidgetKey;
  position: number;
  enabled: boolean;
}

export interface WidgetLayoutEntry {
  key: WidgetKey;
  enabled: boolean;
}

export type DataSourceStatus = "not_configured" | "enabled" | "disabled";

export interface SyncRun {
  id: string;
  startedAt: string;
  finishedAt: string | null;
  status: "running" | "succeeded" | "failed";
  itemsCount: number | null;
  errorMessage: string | null;
}

export interface DataSource {
  id: string;
  kind: string;
  homepageUrl: string;
  status: DataSourceStatus;
  isOfficial: boolean;
  lastSuccessAt: string | null;
  lastError: string | null;
  lastSync: SyncRun | null;
}

export interface SystemInfo {
  appVersion: string;
  dataDir: string;
  databasePath: string;
  logDir: string;
  iconCacheDir: string;
}

export interface IconCacheStats {
  files: number;
  bytes: number;
}

export interface BackupSummary {
  profiles: number;
  goals: number;
  netWorthEntries: number;
  builds: number;
  progressionTracks: number;
  islands: number;
  guides: number;
}

// ── Catalogue (community source: ao-data/ao-bin-dumps) ──────────────────────

/** Display and storage order of equipment slots. */
export const EQUIPMENT_SLOTS = [
  "main_hand",
  "off_hand",
  "head",
  "armor",
  "shoes",
  "cape",
  "bag",
  "mount",
  "food",
  "potion",
] as const;
export type EquipmentSlot = (typeof EQUIPMENT_SLOTS)[number];

export interface CatalogItem {
  /** Game identifier incl. enchantment, e.g. `T4_BAG@1`. Language independent. */
  itemId: string;
  baseId: string;
  tier: number | null;
  enchantment: number;
  nameEn: string | null;
  nameFr: string | null;
  /** `null` for items that cannot be equipped. */
  slot: EquipmentSlot | null;
  twoHanded: boolean;
  /** Base item power from the game data (normal quality, no mastery bonus). */
  itemPower: number | null;
  /** Number the game uses for this item in its messages. */
  gameIndex: number | null;
}

export interface CatalogStatus {
  itemCount: number;
  /** 0 with items means the catalogue predates equipment data: it must be updated. */
  equipmentCount: number;
  /** 0 with items: the catalogue predates in-game numbers and must be updated. */
  indexedCount: number;
  /** Items that can be crafted or refined; 0 with items: the catalogue predates recipes. */
  recipeCount: number;
  importedAt: string | null;
  sourceUrl: string;
}

export interface ItemSearch {
  text: string;
  tier?: number | null;
  enchantment?: number | null;
  slot?: EquipmentSlot | null;
  limit?: number;
}

export interface ItemDetail {
  item: CatalogItem;
  variants: CatalogItem[];
}

// ── Market (community source: Albion Online Data Project) ───────────────────

export const MARKET_LOCATIONS = [
  "bridgewatch",
  "caerleon",
  "fort_sterling",
  "lymhurst",
  "martlock",
  "thetford",
  "brecilien",
  "black_market",
] as const;
export type MarketLocation = (typeof MARKET_LOCATIONS)[number];

export const QUALITIES = [1, 2, 3, 4, 5] as const;
export type Quality = (typeof QUALITIES)[number];

/** One location × quality line. `null` = no data at the source (never zero). */
export interface MarketPrice {
  location: MarketLocation;
  quality: number;
  sellPriceMin: number | null;
  sellPriceMinAt: string | null;
  sellPriceMax: number | null;
  sellPriceMaxAt: string | null;
  buyPriceMin: number | null;
  buyPriceMinAt: string | null;
  buyPriceMax: number | null;
  buyPriceMaxAt: string | null;
  provider: string;
  retrievedAt: string;
}

export interface ItemPrices {
  itemId: string;
  region: Region;
  prices: MarketPrice[];
}

export type TimeScale = "1" | "6" | "24";

export interface HistoryPoint {
  observedAt: string;
  avgPrice: number;
  itemCount: number;
}

export interface HistorySeries {
  location: MarketLocation;
  quality: number;
  points: HistoryPoint[];
}

export interface ItemHistory {
  itemId: string;
  region: Region;
  quality: number;
  timeScale: TimeScale;
  series: HistorySeries[];
  retrievedAt: string | null;
}

// ── Net worth (manual) ───────────────────────────────────────────────────────

export interface NetWorthEntry {
  id: string;
  profileId: string;
  /** Calendar date `YYYY-MM-DD`. */
  recordedOn: string;
  liquidSilver: number;
  assetsEstimate: number | null;
  note: string | null;
  /** `capture`: written by Basile from the game; editing it makes it `manual`. */
  source: "manual" | "capture";
  createdAt: string;
  updatedAt: string;
}

// ── Islands (kept by hand) ───────────────────────────────────────────────────

export const BUILDINGS = [
  "farm",
  "herb_garden",
  "pasture",
  "kennel",
  "house",
  "workshop",
  "other",
] as const;
export type Building = (typeof BUILDINGS)[number];
export type IslandKind = "personal" | "guild";

export interface Plot {
  id: string;
  building: Building;
  /** Seed, sapling or young animal there (catalogue id). */
  cropItemId: string | null;
  /** Calendar date `YYYY-MM-DD`. */
  plantedOn: string | null;
  notes: string | null;
}

export interface PlotView extends Plot {
  crop: CatalogItem | null;
}

export interface Harvest {
  id: string;
  islandId: string;
  /** `null` when not given or when the plot was removed since. */
  plotId: string | null;
  harvestedOn: string;
  itemId: string;
  quantity: number;
  createdAt: string;
}

export interface HarvestView extends Harvest {
  item: CatalogItem | null;
}

export interface IslandView {
  id: string;
  profileId: string;
  name: string;
  kind: IslandKind;
  /** 1 to 6, `null` when not entered. */
  level: number | null;
  notes: string | null;
  plots: PlotView[];
  /** Latest harvests, most recent first. */
  harvests: HarvestView[];
  createdAt: string;
  updatedAt: string;
}

export interface PlotInput {
  /** Kept for an existing plot (harvests point to it); absent for a new one. */
  id: string | null;
  building: Building;
  cropItemId: string | null;
  plantedOn: string | null;
  notes: string | null;
}

export interface IslandInput {
  name: string;
  kind: IslandKind;
  level: number | null;
  notes: string | null;
  plots: PlotInput[];
}

export interface HarvestInput {
  harvestedOn: string;
  plotId: string | null;
  itemId: string;
  quantity: number;
}

// ── Crafting and refining (recipes from the game data) ──────────────────────

export interface Ingredient {
  itemId: string;
  count: number;
  /** Whether the resource return rate applies (artefacts, tokens: never returned). */
  returnable: boolean;
}

export interface IngredientView extends Ingredient {
  item: CatalogItem | null;
}

export interface RecipeView {
  variant: number;
  /** Items produced by one craft. */
  amount: number;
  /** Silver asked by the game per craft. */
  silver: number;
  /** Base focus of one craft, before specialisation reductions. */
  focus: number | null;
  /** Base of the station usage fee; `null` when an ingredient has no known value. */
  itemValue: number | null;
  ingredients: IngredientView[];
}

export interface CraftingView {
  item: CatalogItem;
  /** Empty when the item cannot be crafted. */
  recipes: RecipeView[];
}

// ── Data read from the game (passive capture) ────────────────────────────────

/** Health and energy when the character entered its current zone. */
export interface Vitals {
  health: number;
  healthMax: number;
  energy: number;
  energyMax: number;
}

export interface CharacterGameState {
  silver: number;
  gold: number | null;
  fame: number | null;
  vitals: Vitals | null;
  observedAt: string;
}

export interface EquippedItemView {
  slot: EquipmentSlot;
  gameIndex: number;
  /** `null` when the catalogue does not know this in-game number. */
  item: CatalogItem | null;
  quality: number | null;
  /** The game's estimated value of the worn item; `null` when unknown. */
  value: number | null;
}

/** What the character wore the last time the game said so (empty slots left out). */
export interface EquipmentView {
  observedAt: string;
  items: EquippedItemView[];
  knownValue: number;
  unknownItems: number;
}

/** A play session: from the first thing seen in game to 30 minutes without activity. */
export interface GameSession {
  id: string;
  startedAt: string;
  lastActivityAt: string;
  /** `null` until the game has given the fame total. */
  fameGained: number | null;
  /** Purse change (spending makes it lower). */
  silverNet: number;
  silverLooted: number;
  /** Items picked up, most valuable first. */
  loot: BankItemView[];
  lootValue: number;
  lootUnknown: number;
}

export interface BankItemView {
  gameIndex: number | null;
  quantity: number;
  quality: number | null;
  /** Game's estimated value of one unit; `null` for untradable items. */
  unitValue: number | null;
  item: CatalogItem | null;
  totalValue: number | null;
}

export interface BankTabView {
  tabIndex: number;
  tabName: string | null;
  observedAt: string;
  /** Most valuable first. */
  items: BankItemView[];
  knownValue: number;
  unknownItems: number;
}

export interface BankView {
  zoneId: string;
  zoneName: string | null;
  tabs: BankTabView[];
  knownValue: number;
  unknownItems: number;
}

export interface GameOverview {
  profileId: string;
  character: CharacterGameState | null;
  equipment: EquipmentView | null;
  banks: BankView[];
  /** Guild banks seen by the character: informative, not part of its net worth. */
  guildBanks: BankView[];
  bankValue: number;
  bankUnknownItems: number;
}

export interface NetWorthInput {
  recordedOn: string;
  liquidSilver: number;
  assetsEstimate: number | null;
  note: string | null;
}

// ── Builds ───────────────────────────────────────────────────────────────────

export const BUILD_CONTENTS = ["pve", "pvp", "gathering", "other"] as const;
export type BuildContent = (typeof BUILD_CONTENTS)[number];

export const GROUP_SIZES = ["solo", "group", "zvz"] as const;
export type GroupSize = (typeof GROUP_SIZES)[number];

export interface BuildSlot {
  slot: EquipmentSlot;
  itemId: string;
  quality: number;
  /** Absent when the item is not in the local catalogue. */
  item?: CatalogItem;
}

export interface Build {
  id: string;
  name: string;
  content: BuildContent;
  groupSize: GroupSize | null;
  notes: string | null;
  favorite: boolean;
  tags: string[];
  /** In `EQUIPMENT_SLOTS` order; empty slots are absent. */
  slots: BuildSlot[];
  createdAt: string;
  updatedAt: string;
}

export interface BuildSlotInput {
  slot: EquipmentSlot;
  itemId: string;
  quality: number;
}

export interface BuildInput {
  name: string;
  content: BuildContent;
  groupSize: GroupSize | null;
  notes: string | null;
  tags: string[];
  slots: BuildSlotInput[];
}

export interface CostLine {
  slot: EquipmentSlot;
  itemId: string;
  quality: number;
  /** Lowest cached sell order of this quality or better; `null` = no price known. */
  unitPrice: number | null;
  location: MarketLocation | null;
  offerQuality: number | null;
  observedAt: string | null;
}

export interface BuildCost {
  buildId: string;
  region: Region;
  lines: CostLine[];
  /** Sum of known prices only: incomplete whenever `missing > 0`. */
  knownTotal: number;
  missing: number;
  oldestObservedAt: string | null;
  retrievedAt: string | null;
}

// ── Progression (manual) ─────────────────────────────────────────────────────

export const TRACK_KINDS = ["mastery", "specialization", "other"] as const;
export type TrackKind = (typeof TRACK_KINDS)[number];

export interface ProgressEntry {
  id: string;
  trackId: string;
  /** Calendar date `YYYY-MM-DD`. */
  recordedOn: string;
  level: number;
  note: string | null;
  createdAt: string;
}

export interface ProgressionTrack {
  id: string;
  profileId: string;
  name: string;
  kind: TrackKind;
  targetLevel: number | null;
  notes: string | null;
  /** Oldest first; the current level is the last entry's. */
  entries: ProgressEntry[];
  createdAt: string;
  updatedAt: string;
}

export interface TrackInput {
  name: string;
  kind: TrackKind;
  targetLevel: number | null;
  notes: string | null;
}

export interface EntryInput {
  recordedOn: string;
  level: number;
  note: string | null;
}

export interface NewTrackInput extends TrackInput {
  initial: EntryInput | null;
}

// ── Character (official gameinfo API + local game settings) ──────────────────

export interface GameCharacterHit {
  gameId: string;
  name: string;
  guildName: string | null;
  allianceName: string | null;
  killFame: number;
}

/** Lifetime values published by the official API; `null` = not given. */
export interface CharacterStats {
  killFame: number | null;
  deathFame: number | null;
  fameRatio: number | null;
  pveTotal: number | null;
  pveRoyal: number | null;
  pveOutlands: number | null;
  pveAvalon: number | null;
  pveHellgate: number | null;
  pveCorrupted: number | null;
  pveMists: number | null;
  gatheringTotal: number | null;
  gatheringFiber: number | null;
  gatheringHide: number | null;
  gatheringOre: number | null;
  gatheringRock: number | null;
  gatheringWood: number | null;
  craftingTotal: number | null;
  fishingFame: number | null;
  farmingFame: number | null;
  crystalLeague: number | null;
}

export interface CharacterSnapshot {
  id: string;
  profileId: string;
  gameId: string;
  provider: string;
  guildName: string | null;
  allianceName: string | null;
  stats: CharacterStats;
  sourceTime: string | null;
  retrievedAt: string;
}

export interface CharacterOverview {
  profileId: string;
  gameId: string | null;
  /** Oldest first. */
  snapshots: CharacterSnapshot[];
  syncedAt: string | null;
}

export interface DetectedCharacter {
  name: string;
  profileId: string | null;
  /** When the capture last saw it playing without a profile; `null`: from the settings files. */
  seenInGameAt: string | null;
}

/** A backup Basile wrote by itself (daily, or just before a restore). */
export interface AutoBackup {
  fileName: string;
  /** `YYYY-MM-DD` for a daily backup, a timestamp for a safety copy. */
  label: string;
  beforeRestore: boolean;
  sizeBytes: number;
}

// ----- Meta builds -----

export const META_SIZES = ["solo", "small", "medium", "large"] as const;
/** Attackers in a kill: 1, 2 to 5, 6 to 20, more than 20. */
export type MetaSize = (typeof META_SIZES)[number];
export type MetaSort = "score" | "popular" | "win_rate";
export type MetaGrouping = "build" | "weapon";

export interface MetaQuery {
  region: Region;
  days: number;
  size: MetaSize | null;
  grouping: MetaGrouping;
  sort: MetaSort;
  search: string | null;
  minGames: number;
}

export interface MetaItem {
  slot: EquipmentSlot;
  itemId: string;
  item: CatalogItem | null;
}

export interface MetaBuild {
  /** Worn set or weapon: the key of the detail query. */
  key: string;
  items: MetaItem[];
  wins: number;
  losses: number;
  winRate: number;
  /** Win rate corrected for the number of fights (lower bound of its 95 % interval). */
  score: number;
  averageItemPower: number | null;
  lastSeenAt: string;
  variants: number;
}

export interface MetaPvpView {
  builds: MetaBuild[];
  killCount: number;
  oldestAt: string | null;
  newestAt: string | null;
  lastCollectedAt: string | null;
  autoCollect: boolean;
}

export interface MetaChoice {
  itemId: string;
  item: CatalogItem | null;
  count: number;
}

export interface MetaSizeStat {
  size: MetaSize;
  wins: number;
  losses: number;
}

export interface MetaBuildDetail {
  key: string;
  sizes: MetaSizeStat[];
  foods: MetaChoice[];
  potions: MetaChoice[];
  mounts: MetaChoice[];
  sets: MetaBuild[];
}

export interface CollectReport {
  newKills: number;
  killCount: number;
}

export type GuideKind = "pve" | "pvp";
export const GUIDE_ACTIVITIES = [
  "open_world",
  "dungeon",
  "corrupted",
  "mists",
  "depths",
  "hellgate",
  "zvz",
  "ganking",
  "gathering",
  "crystal",
] as const;
export type GuideActivity = (typeof GUIDE_ACTIVITIES)[number];
export const GUIDE_ROLES = ["tank", "healer", "support", "melee", "ranged"] as const;
export type GuideRole = (typeof GUIDE_ROLES)[number];

/** An item as the guide names it (English game name), with its catalogue entry if found. */
export interface GuideItemRef {
  name: string;
  itemId: string | null;
  item: CatalogItem | null;
}

export interface GuideSlot {
  slot: EquipmentSlot;
  item: GuideItemRef;
  alternatives: GuideItemRef[];
  /** Spell names as the guide writes them (English). */
  skills: string[];
}

export interface MetaGuide {
  pageId: number;
  title: string;
  url: string;
  kind: GuideKind;
  activities: string[];
  roles: string[];
  slots: GuideSlot[];
  updatedAt: string;
}

export interface MetaGuidesView {
  guides: MetaGuide[];
  fetchedAt: string | null;
}

// ----- World -----

export const ZONE_PVPS = ["city", "safe", "yellow", "red", "black"] as const;
/** PvP rules of a zone as the game colours it (blue zones are "safe"). */
export type ZonePvp = (typeof ZONE_PVPS)[number];
export type ZoneRegion = "royal" | "outlands";
export const ZONE_BIOMES = ["swamp", "forest", "highland", "mountain", "steppe"] as const;
export type LinkKind = "road" | "portal";
export const AVOID_OPTIONS = ["nothing", "black", "lethal"] as const;
export type Avoid = (typeof AVOID_OPTIONS)[number];

export interface MapZone {
  zoneId: string;
  name: string;
  pvp: ZonePvp;
  region: ZoneRegion;
  tier: number | null;
  biome: string | null;
  /** Position on the game's world map (its own units; north is +y). */
  x: number;
  y: number;
  dungeons: number;
}

export interface MapLink {
  a: string;
  b: string;
  kind: LinkKind;
}

export interface ZoneFavorite {
  zoneId: string;
  note: string;
  createdAt: string;
}

export interface FavoriteInput {
  zoneId: string;
  note: string;
}

export interface WorldView {
  zones: MapZone[];
  links: MapLink[];
  favorites: ZoneFavorite[];
  importedAt: string | null;
}

export interface RouteStep {
  zoneId: string;
  name: string;
  pvp: ZonePvp;
  tier: number | null;
  /** How the zone is reached from the previous one; `null` for the start. */
  via: LinkKind | null;
}

export interface Route {
  steps: RouteStep[];
  jumps: number;
  redZones: number;
  blackZones: number;
}

// ----- Activity guides (written by the player) -----

export const ACTIVITIES = [
  "solo_dungeon",
  "group_dungeon",
  "avalonian_dungeon",
  "open_world",
  "roads",
  "mists",
  "corrupted",
  "hellgate",
  "depths",
  "faction",
  "ganking",
  "zvz",
  "arena",
  "gathering",
  "fishing",
  "crafting",
  "trading",
  "island",
  "other",
] as const;
export type Activity = (typeof ACTIVITIES)[number];

export interface ActivityGuide {
  id: string;
  title: string;
  activity: Activity;
  summary: string | null;
  /** Free text: `#` headings, `-` bullets, `1.` numbered steps. */
  body: string | null;
  checklist: string[];
  tags: string[];
  buildIds: string[];
  zoneIds: string[];
  source: string | null;
  /** `YYYY-MM-DD` the player last checked the guide in game. */
  verifiedOn: string | null;
  favorite: boolean;
  createdAt: string;
  updatedAt: string;
}

export interface GuideInput {
  title: string;
  activity: Activity;
  summary: string | null;
  body: string | null;
  checklist: string[];
  tags: string[];
  buildIds: string[];
  zoneIds: string[];
  source: string | null;
  verifiedOn: string | null;
}

export type AppErrorCode =
  | "validation"
  | "not_found"
  | "database"
  | "serialization"
  | "io"
  | "invalid_backup"
  | "network"
  | "rate_limited"
  | "provider"
  | "ipc_unavailable"
  | "unknown";

/** Map of every IPC command: arguments and result. */
export interface Commands {
  list_profiles: { args: Record<string, never>; result: Profile[] };
  create_profile: { args: { input: ProfileInput }; result: Profile };
  update_profile: { args: { id: string; input: ProfileInput }; result: Profile };
  delete_profile: { args: { id: string }; result: null };
  list_goals: { args: { profileId: string }; result: Goal[] };
  create_goal: { args: { profileId: string; input: GoalInput }; result: Goal };
  update_goal: { args: { id: string; input: GoalInput }; result: Goal };
  set_goal_status: { args: { id: string; status: GoalStatus }; result: Goal };
  delete_goal: { args: { id: string }; result: null };
  get_settings: { args: Record<string, never>; result: AppSettings };
  update_settings: { args: { patch: SettingsPatch }; result: AppSettings };
  set_active_profile: { args: { profileId: string | null }; result: AppSettings };
  get_dashboard_widgets: { args: Record<string, never>; result: DashboardWidget[] };
  save_dashboard_layout: { args: { layout: WidgetLayoutEntry[] }; result: DashboardWidget[] };
  list_data_sources: { args: Record<string, never>; result: DataSource[] };
  get_system_info: { args: Record<string, never>; result: SystemInfo };
  export_backup: { args: { path: string }; result: BackupSummary };
  import_backup: { args: { path: string }; result: BackupSummary };
  get_icon_cache_stats: { args: Record<string, never>; result: IconCacheStats };
  get_capture_status: { args: Record<string, never>; result: CaptureStatus };
  get_game_overview: { args: { profileId: string }; result: GameOverview };
  get_crafting: { args: { itemId: string }; result: CraftingView };
  list_islands: { args: { profileId: string }; result: IslandView[] };
  list_auto_backups: { args: Record<string, never>; result: AutoBackup[] };
  get_meta_pvp: { args: { query: MetaQuery }; result: MetaPvpView };
  get_world: { args: Record<string, never>; result: WorldView };
  import_world: { args: Record<string, never>; result: WorldView };
  plan_route: { args: { from: string; to: string; avoid: Avoid }; result: Route | null };
  save_zone_favorite: { args: { input: FavoriteInput }; result: ZoneFavorite };
  delete_zone_favorite: { args: { zoneId: string }; result: null };
  list_guides: { args: Record<string, never>; result: ActivityGuide[] };
  get_guide: { args: { id: string }; result: ActivityGuide };
  create_guide: { args: { input: GuideInput }; result: ActivityGuide };
  update_guide: { args: { id: string; input: GuideInput }; result: ActivityGuide };
  set_guide_favorite: { args: { id: string; favorite: boolean }; result: ActivityGuide };
  set_guide_verified: { args: { id: string; verifiedOn: string | null }; result: ActivityGuide };
  delete_guide: { args: { id: string }; result: null };
  get_meta_build_detail: { args: { query: MetaQuery; key: string }; result: MetaBuildDetail };
  collect_meta_pvp: { args: { region: Region }; result: CollectReport };
  set_meta_auto_collect: { args: { enabled: boolean }; result: null };
  get_meta_guides: { args: Record<string, never>; result: MetaGuidesView };
  refresh_meta_guides: { args: Record<string, never>; result: MetaGuidesView };
  restore_auto_backup: { args: { fileName: string }; result: BackupSummary };
  create_island: { args: { profileId: string; input: IslandInput }; result: IslandView };
  update_island: { args: { id: string; input: IslandInput }; result: IslandView };
  delete_island: { args: { id: string }; result: null };
  add_harvest: { args: { islandId: string; input: HarvestInput }; result: IslandView };
  delete_harvest: { args: { id: string }; result: null };
  get_cached_prices_many: { args: { itemIds: string[]; region: Region }; result: ItemPrices[] };
  refresh_prices_for: { args: { itemIds: string[]; region: Region }; result: ItemPrices[] };
  list_game_sessions: { args: { profileId: string }; result: GameSession[] };
  get_character_overview: { args: { profileId: string }; result: CharacterOverview };
  sync_character: { args: { profileId: string }; result: CharacterOverview };
  search_game_characters: { args: { region: Region; name: string }; result: GameCharacterHit[] };
  detect_local_characters: { args: Record<string, never>; result: DetectedCharacter[] };
  clear_icon_cache: { args: Record<string, never>; result: IconCacheStats };
  get_catalog_status: { args: Record<string, never>; result: CatalogStatus };
  import_catalog: { args: Record<string, never>; result: CatalogStatus };
  search_items: { args: { query: ItemSearch }; result: CatalogItem[] };
  get_item: { args: { itemId: string }; result: ItemDetail };
  get_cached_prices: { args: { itemId: string; region: Region }; result: ItemPrices };
  refresh_prices: { args: { itemId: string; region: Region }; result: ItemPrices };
  get_cached_history: {
    args: { itemId: string; region: Region; quality: number; timeScale: TimeScale };
    result: ItemHistory;
  };
  refresh_history: {
    args: { itemId: string; region: Region; quality: number; timeScale: TimeScale };
    result: ItemHistory;
  };
  list_net_worth: { args: { profileId: string }; result: NetWorthEntry[] };
  create_net_worth: { args: { profileId: string; input: NetWorthInput }; result: NetWorthEntry };
  update_net_worth: { args: { id: string; input: NetWorthInput }; result: NetWorthEntry };
  delete_net_worth: { args: { id: string }; result: null };
  list_builds: { args: Record<string, never>; result: Build[] };
  get_build: { args: { id: string }; result: Build };
  create_build: { args: { input: BuildInput }; result: Build };
  update_build: { args: { id: string; input: BuildInput }; result: Build };
  duplicate_build: { args: { id: string; name: string }; result: Build };
  set_build_favorite: { args: { id: string; favorite: boolean }; result: Build };
  delete_build: { args: { id: string }; result: null };
  get_build_cost: { args: { id: string; region: Region }; result: BuildCost };
  refresh_build_cost: { args: { id: string; region: Region }; result: BuildCost };
  list_progression: { args: { profileId: string }; result: ProgressionTrack[] };
  create_progression_track: {
    args: { profileId: string; input: NewTrackInput };
    result: ProgressionTrack;
  };
  update_progression_track: { args: { id: string; input: TrackInput }; result: ProgressionTrack };
  delete_progression_track: { args: { id: string }; result: null };
  add_progression_entry: { args: { trackId: string; input: EntryInput }; result: ProgressionTrack };
  delete_progression_entry: { args: { id: string }; result: ProgressionTrack };
}

export type CommandName = keyof Commands;
