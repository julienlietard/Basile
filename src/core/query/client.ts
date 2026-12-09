import { QueryClient } from "@tanstack/react-query";

export function createQueryClient(): QueryClient {
  return new QueryClient({
    defaultOptions: {
      queries: {
        // Local data only changes through our own mutations, which invalidate explicitly.
        staleTime: Infinity,
        retry: 1,
        refetchOnWindowFocus: false,
      },
      mutations: { retry: 0 },
    },
  });
}

export const queryKeys = {
  settings: ["settings"] as const,
  profiles: ["profiles"] as const,
  goals: (profileId: string) => ["goals", profileId] as const,
  goalsAll: ["goals"] as const,
  dashboardWidgets: ["dashboard", "widgets"] as const,
  dataSources: ["dataSources"] as const,
  systemInfo: ["systemInfo"] as const,
  iconCache: ["iconCache"] as const,
  captureStatus: ["captureStatus"] as const,
  character: (profileId: string) => ["character", profileId] as const,
  detectedCharacters: ["character", "detected"] as const,
  catalogStatus: ["catalog", "status"] as const,
  catalogSearch: (
    text: string,
    tier: number | null,
    enchantment: number | null,
    slot: string | null,
  ) => ["catalog", "search", text, tier, enchantment, slot] as const,
  item: (itemId: string) => ["catalog", "item", itemId] as const,
  catalogAll: ["catalog"] as const,
  prices: (region: string, itemId: string) => ["market", "prices", region, itemId] as const,
  history: (region: string, itemId: string, quality: number, timeScale: string) =>
    ["market", "history", region, itemId, quality, timeScale] as const,
  netWorth: (profileId: string) => ["netWorth", profileId] as const,
  netWorthAll: ["netWorth"] as const,
  crafting: (itemId: string) => ["crafting", itemId] as const,
  islands: (profileId: string) => ["islands", profileId] as const,
  islandsAll: ["islands"] as const,
  autoBackups: ["autoBackups"] as const,
  metaAll: ["meta"] as const,
  world: ["world"] as const,
  guides: ["guides"] as const,
  guide: (id: string) => ["guides", "one", id] as const,
  route: (from: string, to: string, avoid: string) => ["world", "route", from, to, avoid] as const,
  metaPvp: (query: object) => ["meta", "pvp", query] as const,
  metaDetail: (query: object, key: string) => ["meta", "detail", query, key] as const,
  metaGuides: ["meta", "guides"] as const,
  pricesMany: (region: string, itemIds: readonly string[]) =>
    ["prices", "many", region, ...itemIds] as const,
  gameOverview: (profileId: string) => ["netWorth", "game", profileId] as const,
  // Under "netWorth" too: refreshed with the rest of the game data when the capture stores.
  gameSessions: (profileId: string) => ["netWorth", "sessions", profileId] as const,
  builds: ["builds"] as const,
  build: (id: string) => ["builds", "one", id] as const,
  buildCost: (id: string, region: string) => ["builds", "cost", id, region] as const,
  progression: (profileId: string) => ["progression", profileId] as const,
  progressionAll: ["progression"] as const,
};
