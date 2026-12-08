import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { ProfileInput } from "@/core/contracts";
import { command } from "@/core/ipc/invoke";
import { queryKeys } from "@/core/query/client";
import { useSettings } from "@/modules/settings/api";

export const profileApi = {
  list: () => command("list_profiles"),
  create: (input: ProfileInput) => command("create_profile", { input }),
  update: (id: string, input: ProfileInput) => command("update_profile", { id, input }),
  remove: (id: string) => command("delete_profile", { id }),
};

export function useProfiles() {
  return useQuery({ queryKey: queryKeys.profiles, queryFn: profileApi.list });
}

/** Active profile resolved from settings + profile list. */
export function useActiveProfile() {
  const settings = useSettings();
  const profiles = useProfiles();
  const id = settings.data?.activeProfileId ?? null;
  return {
    profile: profiles.data?.find((p) => p.id === id) ?? null,
    isLoading: settings.isLoading || profiles.isLoading,
    error: settings.error ?? profiles.error,
  };
}

function useInvalidateProfiles() {
  const client = useQueryClient();
  return () =>
    Promise.all([
      client.invalidateQueries({ queryKey: queryKeys.profiles }),
      // Creating/deleting a profile may change the active profile.
      client.invalidateQueries({ queryKey: queryKeys.settings }),
    ]);
}

export function useCreateProfile() {
  const invalidate = useInvalidateProfiles();
  return useMutation({ mutationFn: profileApi.create, onSuccess: invalidate });
}

export function useUpdateProfile() {
  const invalidate = useInvalidateProfiles();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: ProfileInput }) =>
      profileApi.update(id, input),
    onSuccess: invalidate,
  });
}

export function useDeleteProfile() {
  const client = useQueryClient();
  const invalidate = useInvalidateProfiles();
  return useMutation({
    mutationFn: profileApi.remove,
    onSuccess: async (_data, id) => {
      client.removeQueries({ queryKey: queryKeys.goals(id) });
      await invalidate();
    },
  });
}
