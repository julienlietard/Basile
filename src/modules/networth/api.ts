import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { NetWorthInput } from "@/core/contracts";
import { command } from "@/core/ipc/invoke";
import { queryKeys } from "@/core/query/client";

export const netWorthApi = {
  list: (profileId: string) => command("list_net_worth", { profileId }),
  create: (profileId: string, input: NetWorthInput) =>
    command("create_net_worth", { profileId, input }),
  update: (id: string, input: NetWorthInput) => command("update_net_worth", { id, input }),
  remove: (id: string) => command("delete_net_worth", { id }),
};

export function useNetWorth(profileId: string | null) {
  return useQuery({
    queryKey: queryKeys.netWorth(profileId ?? "none"),
    queryFn: () => netWorthApi.list(profileId as string),
    enabled: profileId !== null,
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
