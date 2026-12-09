import { keepPreviousData, useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type {
  EquipmentSlot,
  ItemHistory,
  ItemPrices,
  ItemSearch,
  Region,
  TimeScale,
} from "@/core/contracts";
import { command } from "@/core/ipc/invoke";
import { queryKeys } from "@/core/query/client";
import { useActiveProfile } from "@/modules/profile/api";
import { useSettings } from "@/modules/settings/api";

export const marketApi = {
  catalogStatus: () => command("get_catalog_status"),
  importCatalog: () => command("import_catalog"),
  search: (query: ItemSearch) => command("search_items", { query }),
  item: (itemId: string) => command("get_item", { itemId }),
  cachedPrices: (itemId: string, region: Region) =>
    command("get_cached_prices", { itemId, region }),
  refreshPrices: (itemId: string, region: Region) => command("refresh_prices", { itemId, region }),
  cachedHistory: (itemId: string, region: Region, quality: number, timeScale: TimeScale) =>
    command("get_cached_history", { itemId, region, quality, timeScale }),
  refreshHistory: (itemId: string, region: Region, quality: number, timeScale: TimeScale) =>
    command("refresh_history", { itemId, region, quality, timeScale }),
};

/** Market server: the active profile's region, else the default region from settings. */
export function useDefaultMarketRegion(): Region | null {
  const { profile } = useActiveProfile();
  const settings = useSettings();
  return profile?.region ?? settings.data?.defaultRegion ?? null;
}

export function useCatalogStatus() {
  return useQuery({ queryKey: queryKeys.catalogStatus, queryFn: marketApi.catalogStatus });
}

export function useImportCatalog() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: marketApi.importCatalog,
    onSuccess: async (status) => {
      client.setQueryData(queryKeys.catalogStatus, status);
      await client.invalidateQueries({ queryKey: queryKeys.catalogAll });
    },
    // Success and failure are both recorded on the data source.
    onSettled: () => client.invalidateQueries({ queryKey: queryKeys.dataSources }),
  });
}

export function useItemSearch(
  text: string,
  tier: number | null,
  enchantment: number | null,
  enabled: boolean,
  slot: EquipmentSlot | null = null,
) {
  return useQuery({
    queryKey: queryKeys.catalogSearch(text, tier, enchantment, slot),
    queryFn: () => marketApi.search({ text, tier, enchantment, slot }),
    enabled,
    placeholderData: keepPreviousData,
  });
}

export function useItem(itemId: string) {
  return useQuery({
    queryKey: queryKeys.item(itemId),
    queryFn: () => marketApi.item(itemId),
    retry: false,
  });
}

export function useCachedPrices(itemId: string, region: Region | null) {
  return useQuery({
    queryKey: queryKeys.prices(region ?? "none", itemId),
    queryFn: () => marketApi.cachedPrices(itemId, region as Region),
    enabled: region !== null,
  });
}

export function useRefreshPrices() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ itemId, region }: { itemId: string; region: Region }) =>
      marketApi.refreshPrices(itemId, region),
    onSuccess: (prices: ItemPrices) =>
      client.setQueryData(queryKeys.prices(prices.region, prices.itemId), prices),
    onSettled: () => client.invalidateQueries({ queryKey: queryKeys.dataSources }),
  });
}

export function useCachedHistory(
  itemId: string,
  region: Region | null,
  quality: number,
  timeScale: TimeScale,
) {
  return useQuery({
    queryKey: queryKeys.history(region ?? "none", itemId, quality, timeScale),
    queryFn: () => marketApi.cachedHistory(itemId, region as Region, quality, timeScale),
    enabled: region !== null,
  });
}

export function useRefreshHistory() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: (v: { itemId: string; region: Region; quality: number; timeScale: TimeScale }) =>
      marketApi.refreshHistory(v.itemId, v.region, v.quality, v.timeScale),
    onSuccess: (h: ItemHistory) =>
      client.setQueryData(queryKeys.history(h.region, h.itemId, h.quality, h.timeScale), h),
    onSettled: () => client.invalidateQueries({ queryKey: queryKeys.dataSources }),
  });
}
