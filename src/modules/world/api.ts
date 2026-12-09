import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { Avoid, FavoriteInput, WorldView } from "@/core/contracts";
import { command } from "@/core/ipc/invoke";
import { queryKeys } from "@/core/query/client";

export const worldApi = {
  world: () => command("get_world"),
  importWorld: () => command("import_world"),
  route: (from: string, to: string, avoid: Avoid) => command("plan_route", { from, to, avoid }),
  saveFavorite: (input: FavoriteInput) => command("save_zone_favorite", { input }),
  deleteFavorite: (zoneId: string) => command("delete_zone_favorite", { zoneId }),
};

export function useWorld() {
  return useQuery({ queryKey: queryKeys.world, queryFn: worldApi.world });
}

export function useImportWorld() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: worldApi.importWorld,
    onSuccess: (view) => {
      client.setQueryData(queryKeys.world, view);
      void client.invalidateQueries({ queryKey: queryKeys.world });
    },
    onSettled: () => client.invalidateQueries({ queryKey: queryKeys.dataSources }),
  });
}

/** Safest way between two zones; `null` when they are not connected. */
export function useRoute(from: string | null, to: string | null, avoid: Avoid) {
  return useQuery({
    queryKey: queryKeys.route(from ?? "", to ?? "", avoid),
    queryFn: () => worldApi.route(from as string, to as string, avoid),
    enabled: from !== null && to !== null,
  });
}

function useFavoriteUpdate() {
  const client = useQueryClient();
  return (update: (view: WorldView) => WorldView) =>
    client.setQueryData<WorldView>(queryKeys.world, (view) => (view ? update(view) : view));
}

export function useSaveFavorite() {
  const update = useFavoriteUpdate();
  return useMutation({
    mutationFn: worldApi.saveFavorite,
    onSuccess: (saved) =>
      update((view) => ({
        ...view,
        favorites: [...view.favorites.filter((f) => f.zoneId !== saved.zoneId), saved],
      })),
  });
}

export function useDeleteFavorite() {
  const update = useFavoriteUpdate();
  return useMutation({
    mutationFn: worldApi.deleteFavorite,
    onSuccess: (_, zoneId) =>
      update((view) => ({ ...view, favorites: view.favorites.filter((f) => f.zoneId !== zoneId) })),
  });
}
