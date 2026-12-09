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

export const WIDGET_KEYS = ["profile", "goals", "shortcuts", "data_sources"] as const;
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
}

/** What the character wore the last time the game said so (empty slots left out). */
export interface EquipmentView {
  observedAt: string;
  items: EquippedItemView[];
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
