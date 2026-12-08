import { useMutation, useQuery, useQueryClient } from "@tanstack/react-query";
import type { GoalInput, GoalStatus } from "@/core/contracts";
import { command } from "@/core/ipc/invoke";
import { queryKeys } from "@/core/query/client";

export const goalApi = {
  list: (profileId: string) => command("list_goals", { profileId }),
  create: (profileId: string, input: GoalInput) => command("create_goal", { profileId, input }),
  update: (id: string, input: GoalInput) => command("update_goal", { id, input }),
  setStatus: (id: string, status: GoalStatus) => command("set_goal_status", { id, status }),
  remove: (id: string) => command("delete_goal", { id }),
};

export function useGoals(profileId: string | null) {
  return useQuery({
    queryKey: queryKeys.goals(profileId ?? "none"),
    queryFn: () => goalApi.list(profileId as string),
    enabled: profileId !== null,
  });
}

function useInvalidateGoals() {
  const client = useQueryClient();
  return () => client.invalidateQueries({ queryKey: queryKeys.goalsAll });
}

export function useCreateGoal() {
  const invalidate = useInvalidateGoals();
  return useMutation({
    mutationFn: ({ profileId, input }: { profileId: string; input: GoalInput }) =>
      goalApi.create(profileId, input),
    onSuccess: invalidate,
  });
}

export function useUpdateGoal() {
  const invalidate = useInvalidateGoals();
  return useMutation({
    mutationFn: ({ id, input }: { id: string; input: GoalInput }) => goalApi.update(id, input),
    onSuccess: invalidate,
  });
}

export function useSetGoalStatus() {
  const invalidate = useInvalidateGoals();
  return useMutation({
    mutationFn: ({ id, status }: { id: string; status: GoalStatus }) =>
      goalApi.setStatus(id, status),
    onSuccess: invalidate,
  });
}

export function useDeleteGoal() {
  const invalidate = useInvalidateGoals();
  return useMutation({ mutationFn: goalApi.remove, onSuccess: invalidate });
}
