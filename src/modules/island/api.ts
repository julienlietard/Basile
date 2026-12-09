import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { HarvestInput, IslandInput } from "@/core/contracts";
import { command } from "@/core/ipc/invoke";
import { queryKeys } from "@/core/query/client";

export const islandApi = {
  list: (profileId: string) => command("list_islands", { profileId }),
  create: (profileId: string, input: IslandInput) => command("create_island", { profileId, input }),
  update: (id: string, input: IslandInput) => command("update_island", { id, input }),
  remove: (id: string) => command("delete_island", { id }),
  addHarvest: (islandId: string, input: HarvestInput) =>
    command("add_harvest", { islandId, input }),
  removeHarvest: (id: string) => command("delete_harvest", { id }),
};

export function useIslands(profileId: string | null) {
  return useQuery({
    queryKey: queryKeys.islands(profileId ?? "none"),
    queryFn: () => islandApi.list(profileId as string),
    enabled: profileId !== null,
  });
}

/** Every island change refreshes the list (plots and harvests come with it). */
function useIslandMutation<A>(fn: (args: A) => Promise<unknown>) {
  const client = useQueryClient();
  return useMutation({
    mutationFn: fn,
    onSuccess: () => client.invalidateQueries({ queryKey: queryKeys.islandsAll }),
  });
}

export const useCreateIsland = () =>
  useIslandMutation((a: { profileId: string; input: IslandInput }) =>
    islandApi.create(a.profileId, a.input),
  );
export const useUpdateIsland = () =>
  useIslandMutation((a: { id: string; input: IslandInput }) => islandApi.update(a.id, a.input));
export const useDeleteIsland = () => useIslandMutation((id: string) => islandApi.remove(id));
export const useAddHarvest = () =>
  useIslandMutation((a: { islandId: string; input: HarvestInput }) =>
    islandApi.addHarvest(a.islandId, a.input),
  );
export const useDeleteHarvest = () =>
  useIslandMutation((id: string) => islandApi.removeHarvest(id));
