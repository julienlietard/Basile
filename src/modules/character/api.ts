import { useEffect, useRef } from "react";
import { useMutation, useMutationState, useQuery, useQueryClient } from "@tanstack/react-query";
import type { CharacterOverview } from "@/core/contracts";
import { command } from "@/core/ipc/invoke";
import { queryKeys } from "@/core/query/client";
import { useActiveProfile } from "@/modules/profile/api";

export const characterApi = {
  overview: (profileId: string) => command("get_character_overview", { profileId }),
  sync: (profileId: string) => command("sync_character", { profileId }),
  detected: () => command("detect_local_characters"),
};

/** The official API refreshes its statistics a few times a day: no need to ask more often. */
export const SYNC_INTERVAL_MS = 10 * 60_000;

export function needsSync(overview: CharacterOverview, now: number = Date.now()): boolean {
  if (!overview.syncedAt) return true;
  const at = Date.parse(overview.syncedAt);
  return Number.isNaN(at) || now - at > SYNC_INTERVAL_MS;
}

export function useCharacterOverview(profileId: string | null) {
  return useQuery({
    queryKey: queryKeys.character(profileId ?? "none"),
    queryFn: () => characterApi.overview(profileId as string),
    enabled: profileId !== null,
  });
}

const SYNC_KEY = ["character", "sync"] as const;

/**
 * State of the latest synchronisation of one profile, whoever started it (the automatic
 * sync in the app shell or a button): `pending`, the last `error`, or nothing.
 */
export function useSyncState(profileId: string): { pending: boolean; error: unknown } {
  const runs = useMutationState({
    filters: { mutationKey: SYNC_KEY, predicate: (m) => m.state.variables === profileId },
    select: (m) => ({ status: m.state.status, error: m.state.error }),
  });
  const last = runs.at(-1);
  return {
    pending: runs.some((r) => r.status === "pending"),
    error: last?.status === "error" ? last.error : null,
  };
}

export function useSyncCharacter() {
  const client = useQueryClient();
  return useMutation({
    mutationKey: SYNC_KEY,
    mutationFn: characterApi.sync,
    onSuccess: async (overview: CharacterOverview) => {
      client.setQueryData(queryKeys.character(overview.profileId), overview);
      // The guild and the official id live on the profile too.
      await client.invalidateQueries({ queryKey: queryKeys.profiles });
    },
    onSettled: () => client.invalidateQueries({ queryKey: queryKeys.dataSources }),
  });
}

export function useDetectedCharacters() {
  return useQuery({ queryKey: queryKeys.detectedCharacters, queryFn: characterApi.detected });
}

/**
 * Keeps the active character up to date without any click: syncs it once when Basile opens
 * (or the active profile changes) if the last sync is older than the interval, then every
 * interval while Basile stays open. Errors are shown where the data is displayed.
 */
export function useAutoCharacterSync() {
  const { profile } = useActiveProfile();
  const overview = useCharacterOverview(profile?.id ?? null);
  const { mutate } = useSyncCharacter();
  const attempted = useRef(new Set<string>());

  useEffect(() => {
    const id = profile?.id;
    if (!id || !overview.data || overview.data.profileId !== id) return;
    if (attempted.current.has(id) || !needsSync(overview.data)) return;
    attempted.current.add(id);
    mutate(id);
  }, [profile?.id, overview.data, mutate]);

  const profileId = profile?.id ?? null;
  useEffect(() => {
    if (!profileId) return;
    const timer = window.setInterval(() => mutate(profileId), SYNC_INTERVAL_MS);
    return () => window.clearInterval(timer);
  }, [profileId, mutate]);
}
