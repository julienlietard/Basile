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

export interface AppSettings {
  language: Language | null;
  defaultRegion: Region;
  activeProfileId: string | null;
}

export interface SettingsPatch {
  language?: Language;
  defaultRegion?: Region;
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
}

export interface BackupSummary {
  profiles: number;
  goals: number;
}

export type AppErrorCode =
  | "validation"
  | "not_found"
  | "database"
  | "serialization"
  | "io"
  | "invalid_backup"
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
}

export type CommandName = keyof Commands;
