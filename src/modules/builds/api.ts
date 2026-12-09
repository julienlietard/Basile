import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { BuildCost, BuildInput, Region } from "@/core/contracts";
import { command } from "@/core/ipc/invoke";
import { queryKeys } from "@/core/query/client";
import { useCatalogStatus } from "@/modules/market/api";

export const buildsApi = {
  list: () => command("list_builds"),
  get: (id: string) => command("get_build", { id }),
  create: (input: BuildInput) => command("create_build", { input }),
  update: (id: string, input: BuildInput) => command("update_build", { id, input }),
  duplicate: (id: string, name: string) => command("duplicate_build", { id, name }),
  setFavorite: (id: string, favorite: boolean) => command("set_build_favorite", { id, favorite }),
  remove: (id: string) => command("delete_build", { id }),
  cost: (id: string, region: Region) => command("get_build_cost", { id, region }),
  refreshCost: (id: string, region: Region) => command("refresh_build_cost", { id, region }),
};

/** `true` once the catalogue has equipment slots (needed to compose builds). */
export function useEquipmentReady(): { ready: boolean; loading: boolean } {
  const status = useCatalogStatus();
  return { ready: (status.data?.equipmentCount ?? 0) > 0, loading: status.isLoading };
}

export function useBuilds() {
  return useQuery({ queryKey: queryKeys.builds, queryFn: buildsApi.list });
}

export function useBuild(id: string) {
  return useQuery({
    queryKey: queryKeys.build(id),
    queryFn: () => buildsApi.get(id),
    retry: false,
  });
}

/** Every build query (list, one build, costs) is refreshed after a change. */
function useInvalidateBuilds() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: queryKeys.builds });
}

export function useCreateBuild() {
  const invalidate = useInvalidateBuilds();
  return useMutation({ mutationFn: buildsApi.create, onSuccess: invalidate });
}

export function useUpdateBuild() {
  const invalidate = useInvalidateBuilds();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: BuildInput }) => buildsApi.update(id, input),
    onSuccess: invalidate,
  });
}

export function useDuplicateBuild() {
  const invalidate = useInvalidateBuilds();
  return useMutation({
    mutationFn: ({ id, name }: { id: string; name: string }) => buildsApi.duplicate(id, name),
    onSuccess: invalidate,
  });
}

export function useSetBuildFavorite() {
  const invalidate = useInvalidateBuilds();
  return useMutation({
    mutationFn: ({ id, favorite }: { id: string; favorite: boolean }) =>
      buildsApi.setFavorite(id, favorite),
    onSuccess: invalidate,
  });
}

export function useDeleteBuild() {
  const invalidate = useInvalidateBuilds();
  return useMutation({ mutationFn: buildsApi.remove, onSuccess: invalidate });
}

export function useBuildCost(id: string | null, region: Region | null) {
  return useQuery({
    queryKey: queryKeys.buildCost(id ?? "none", region ?? "none"),
    queryFn: () => buildsApi.cost(id as string, region as Region),
    enabled: id !== null && region !== null,
  });
}

export function useRefreshBuildCost() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: ({ id, region }: { id: string; region: Region }) =>
      buildsApi.refreshCost(id, region),
    onSuccess: async (cost: BuildCost) => {
      client.setQueryData(queryKeys.buildCost(cost.buildId, cost.region), cost);
      // Item pages show the same cached prices.
      await client.invalidateQueries({ queryKey: ["market", "prices"] });
    },
    onSettled: () => client.invalidateQueries({ queryKey: queryKeys.dataSources }),
  });
}
