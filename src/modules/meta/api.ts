import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import { openUrl } from "@tauri-apps/plugin-opener";
import type { MetaQuery, Region } from "@/core/contracts";
import { command } from "@/core/ipc/invoke";
import { queryKeys } from "@/core/query/client";

export const metaApi = {
  pvp: (query: MetaQuery) => command("get_meta_pvp", { query }),
  detail: (query: MetaQuery, key: string) => command("get_meta_build_detail", { query, key }),
  collect: (region: Region) => command("collect_meta_pvp", { region }),
  setAutoCollect: (enabled: boolean) => command("set_meta_auto_collect", { enabled }),
  guides: () => command("get_meta_guides"),
  refreshGuides: () => command("refresh_meta_guides"),
};

/** Ranked builds; the previous ranking stays on screen while filters change. */
export function useMetaPvp(query: MetaQuery) {
  return useQuery({
    queryKey: queryKeys.metaPvp(query),
    queryFn: () => metaApi.pvp(query),
    placeholderData: keepPreviousData,
  });
}

export function useMetaDetail(query: MetaQuery, key: string | null) {
  return useQuery({
    queryKey: queryKeys.metaDetail(query, key ?? "none"),
    queryFn: () => metaApi.detail(query, key as string),
    enabled: key !== null,
  });
}

export function useCollectMeta() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (region: Region) => metaApi.collect(region),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: queryKeys.metaAll });
      void client.invalidateQueries({ queryKey: queryKeys.dataSources });
    },
  });
}

export function useSetMetaAutoCollect() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (enabled: boolean) => metaApi.setAutoCollect(enabled),
    onSettled: () => {
      void client.invalidateQueries({ queryKey: queryKeys.metaAll });
      void client.invalidateQueries({ queryKey: queryKeys.dataSources });
    },
  });
}

export function useMetaGuides() {
  return useQuery({ queryKey: queryKeys.metaGuides, queryFn: metaApi.guides });
}

export function useRefreshMetaGuides() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: metaApi.refreshGuides,
    onSuccess: (view) => client.setQueryData(queryKeys.metaGuides, view),
    onSettled: () => client.invalidateQueries({ queryKey: queryKeys.dataSources }),
  });
}

/** Opens a guide in the default browser (the capability only allows MetaBattle and the official site). */
export function openExternal(url: string): Promise<void> {
  return openUrl(url);
}
