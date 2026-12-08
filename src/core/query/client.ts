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
};
