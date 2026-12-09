import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ActivityGuide, GuideInput } from "@/core/contracts";
import { command } from "@/core/ipc/invoke";
import { queryKeys } from "@/core/query/client";

export const guidesApi = {
  list: () => command("list_guides"),
  get: (id: string) => command("get_guide", { id }),
  create: (input: GuideInput) => command("create_guide", { input }),
  update: (id: string, input: GuideInput) => command("update_guide", { id, input }),
  setFavorite: (id: string, favorite: boolean) => command("set_guide_favorite", { id, favorite }),
  setVerified: (id: string, verifiedOn: string | null) =>
    command("set_guide_verified", { id, verifiedOn }),
  remove: (id: string) => command("delete_guide", { id }),
};

export function useGuides() {
  return useQuery({ queryKey: queryKeys.guides, queryFn: guidesApi.list });
}

export function useGuide(id: string) {
  return useQuery({
    queryKey: queryKeys.guide(id),
    queryFn: () => guidesApi.get(id),
    retry: false,
  });
}

/** The list and every open guide are refreshed after a change. */
function useInvalidateGuides() {
  const client = useQueryClient();
  return (saved?: ActivityGuide) => {
    if (saved) client.setQueryData(queryKeys.guide(saved.id), saved);
    return client.invalidateQueries({ queryKey: queryKeys.guides });
  };
}

export function useCreateGuide() {
  const invalidate = useInvalidateGuides();
  return useMutation({ mutationFn: guidesApi.create, onSuccess: (g) => invalidate(g) });
}

export function useUpdateGuide() {
  const invalidate = useInvalidateGuides();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: GuideInput }) => guidesApi.update(id, input),
    onSuccess: (g) => invalidate(g),
  });
}

export function useSetGuideFavorite() {
  const invalidate = useInvalidateGuides();
  return useMutation({
    mutationFn: ({ id, favorite }: { id: string; favorite: boolean }) =>
      guidesApi.setFavorite(id, favorite),
    onSuccess: (g) => invalidate(g),
  });
}

export function useSetGuideVerified() {
  const invalidate = useInvalidateGuides();
  return useMutation({
    mutationFn: ({ id, verifiedOn }: { id: string; verifiedOn: string | null }) =>
      guidesApi.setVerified(id, verifiedOn),
    onSuccess: (g) => invalidate(g),
  });
}

export function useDeleteGuide() {
  const client = useQueryClient();
  return useMutation({
    mutationFn: guidesApi.remove,
    onSuccess: (_, id) => {
      client.removeQueries({ queryKey: queryKeys.guide(id) });
      return client.invalidateQueries({ queryKey: queryKeys.guides });
    },
  });
}
