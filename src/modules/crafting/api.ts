import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ItemPrices, Region } from "@/core/contracts";
import { command } from "@/core/ipc/invoke";
import { queryKeys } from "@/core/query/client";

export const craftingApi = {
  crafting: (itemId: string) => command("get_crafting", { itemId }),
  cachedPrices: (itemIds: string[], region: Region) =>
    command("get_cached_prices_many", { itemIds, region }),
  refreshPrices: (itemIds: string[], region: Region) =>
    command("refresh_prices_for", { itemIds, region }),
};

/** An item and its recipes; not retried (an unknown item is a final answer). */
export function useCrafting(itemId: string | null) {
  return useQuery({
    queryKey: queryKeys.crafting(itemId ?? "none"),
    queryFn: () => craftingApi.crafting(itemId as string),
    enabled: itemId !== null,
    retry: false,
  });
}

/** Cached prices of a recipe's items (output and ingredients), in one call. */
export function usePricesMany(itemIds: string[], region: Region | null) {
  return useQuery({
    queryKey: queryKeys.pricesMany(region ?? "none", itemIds),
    queryFn: () => craftingApi.cachedPrices(itemIds, region as Region),
    enabled: region !== null && itemIds.length > 0,
  });
}

/** One provider request for every item of the recipe. */
export function useRefreshPricesMany() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ itemIds, region }: { itemIds: string[]; region: Region }) =>
      craftingApi.refreshPrices(itemIds, region),
    onSuccess: (prices: ItemPrices[], { itemIds, region }) => {
      client.setQueryData(queryKeys.pricesMany(region, itemIds), prices);
      for (const p of prices) client.setQueryData(queryKeys.prices(p.region, p.itemId), p);
    },
    onSettled: () => client.invalidateQueries({ queryKey: queryKeys.dataSources }),
  });
}
