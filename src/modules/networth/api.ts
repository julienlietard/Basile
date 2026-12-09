import { useEffect } from "react";
import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { NetWorthInput } from "@/core/contracts";
import { BACKEND_EVENTS, onBackendEvent } from "@/core/ipc/events";
import { command } from "@/core/ipc/invoke";
import { queryKeys } from "@/core/query/client";

export const netWorthApi = {
  list: (profileId: string) => command("list_net_worth", { profileId }),
  create: (profileId: string, input: NetWorthInput) =>
    command("create_net_worth", { profileId, input }),
  update: (id: string, input: NetWorthInput) => command("update_net_worth", { id, input }),
  remove: (id: string) => command("delete_net_worth", { id }),
  gameOverview: (profileId: string) => command("get_game_overview", { profileId }),
  sessions: (profileId: string) => command("list_game_sessions", { profileId }),
};

/** Play sessions read from the game, most recent first (live while the game runs). */
export function useGameSessions(profileId: string | null) {
  return useQuery({
    queryKey: queryKeys.gameSessions(profileId ?? "none"),
    queryFn: () => netWorthApi.sessions(profileId as string),
    enabled: profileId !== null,
    refetchInterval: 30_000,
  });
}

/** Groups bursts of capture notifications (a fight can change the purse many times a second). */
const LIVE_REFRESH_MS = 400;

/**
 * Keeps game data live: every time the capture stores something, the purse, equipment, banks
 * and net worth entries on screen are refreshed (at most every LIVE_REFRESH_MS). Mount once.
 */
export function useLiveGameData() {
  const client = useQueryClient();
  useEffect(() => {
    let timer: number | null = null;
    const stop = onBackendEvent(BACKEND_EVENTS.gameDataChanged, () => {
      if (timer !== null) return;
      timer = window.setTimeout(() => {
        timer = null;
        void client.invalidateQueries({ queryKey: queryKeys.netWorthAll });
        // A character playing without a profile shows up in the detection banner.
        void client.invalidateQueries({ queryKey: queryKeys.detectedCharacters });
      }, LIVE_REFRESH_MS);
    });
    return () => {
      stop();
      if (timer !== null) window.clearTimeout(timer);
    };
  }, [client]);
}

/**
 * Purse and banks read from the game. Refreshed every few seconds: the capture writes them in
 * the background while the game runs. The automatic net worth entries follow the same rhythm.
 */
export function useGameOverview(profileId: string | null) {
  return useQuery({
    queryKey: queryKeys.gameOverview(profileId ?? "none"),
    queryFn: () => netWorthApi.gameOverview(profileId as string),
    enabled: profileId !== null,
    // Pushed by the backend as soon as the capture stores something (useLiveGameData);
    // this slow poll is only a safety net.
    refetchInterval: 30_000,
  });
}

export function useNetWorth(profileId: string | null) {
  return useQuery({
    queryKey: queryKeys.netWorth(profileId ?? "none"),
    queryFn: () => netWorthApi.list(profileId as string),
    enabled: profileId !== null,
    // Entries written from the capture arrive through useLiveGameData; safety net only.
    refetchInterval: 30_000,
  });
}

function useInvalidate() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: queryKeys.netWorthAll });
}

export function useCreateNetWorth() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ profileId, input }: { profileId: string; input: NetWorthInput }) =>
      netWorthApi.create(profileId, input),
    onSuccess: invalidate,
  });
}

export function useUpdateNetWorth() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: NetWorthInput }) =>
      netWorthApi.update(id, input),
    onSuccess: invalidate,
  });
}

export function useDeleteNetWorth() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: netWorthApi.remove, onSuccess: invalidate });
}
