/**
 * In-memory stand-in for the Rust backend, plugged in through Tauri's official
 * `mockIPC`. It reproduces the observable rules the UI relies on (first profile
 * becomes active, cascade delete, status timestamps). Rust tests cover the real ones.
 */
import { mockIPC } from "@tauri-apps/api/mocks";
import type {
  AppSettings,
  DashboardWidget,
  DataSource,
  Goal,
  GoalInput,
  GoalStatus,
  Profile,
  ProfileInput,
  SettingsPatch,
  WidgetLayoutEntry,
} from "@/core/contracts";

export interface FakeState {
  profiles: Profile[];
  goals: Goal[];
  settings: AppSettings;
  widgets: DashboardWidget[];
  dataSources: DataSource[];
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

export function installFakeBackend(initial: Partial<FakeState> = {}): FakeState {
  const state: FakeState = {
    profiles: [],
    goals: [],
    settings: { language: "fr-FR", defaultRegion: "europe", activeProfileId: null },
    widgets: [
      { key: "profile", position: 0, enabled: true },
      { key: "goals", position: 1, enabled: true },
      { key: "shortcuts", position: 2, enabled: true },
      { key: "data_sources", position: 3, enabled: true },
    ],
    dataSources: [
      {
        id: "albion_data_project",
        kind: "market_prices",
        homepageUrl: "https://www.albion-online-data.com/",
        status: "not_configured",
        isOfficial: false,
        lastSuccessAt: null,
        lastError: null,
        lastSync: null,
      },
    ],
    calls: [],
    ...initial,
  };

  mockIPC((cmd, payload) => {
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
      case "get_system_info":
        return {
          appVersion: "0.1.0",
          dataDir: "C:\\data",
          databasePath: "C:\\data\\basile.db",
          logDir: "C:\\logs",
        };
      default:
        throw { code: "unknown", message: `unmocked command ${cmd}` };
    }
  });

  return state;
}
