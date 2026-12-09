import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { EntryInput, NewTrackInput, TrackInput } from "@/core/contracts";
import { command } from "@/core/ipc/invoke";
import { queryKeys } from "@/core/query/client";

export const progressionApi = {
  list: (profileId: string) => command("list_progression", { profileId }),
  create: (profileId: string, input: NewTrackInput) =>
    command("create_progression_track", { profileId, input }),
  update: (id: string, input: TrackInput) => command("update_progression_track", { id, input }),
  remove: (id: string) => command("delete_progression_track", { id }),
  addEntry: (trackId: string, input: EntryInput) =>
    command("add_progression_entry", { trackId, input }),
  removeEntry: (id: string) => command("delete_progression_entry", { id }),
};

export function useProgression(profileId: string | null) {
  return useQuery({
    queryKey: queryKeys.progression(profileId ?? "none"),
    queryFn: () => progressionApi.list(profileId as string),
    enabled: profileId !== null,
  });
}

function useInvalidate() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: queryKeys.progressionAll });
}

export function useCreateTrack() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ profileId, input }: { profileId: string; input: NewTrackInput }) =>
      progressionApi.create(profileId, input),
    onSuccess: invalidate,
  });
}

export function useUpdateTrack() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: TrackInput }) =>
      progressionApi.update(id, input),
    onSuccess: invalidate,
  });
}

export function useDeleteTrack() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: progressionApi.remove, onSuccess: invalidate });
}

export function useAddEntry() {
  const invalidate = useInvalidate();
  return useMutation({
    mutationFn: ({ trackId, input }: { trackId: string; input: EntryInput }) =>
      progressionApi.addEntry(trackId, input),
    onSuccess: invalidate,
  });
}

export function useDeleteEntry() {
  const invalidate = useInvalidate();
  return useMutation({ mutationFn: progressionApi.removeEntry, onSuccess: invalidate });
}
