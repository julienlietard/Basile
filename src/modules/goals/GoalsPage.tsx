import { useState } from "react";
import { Flag, Plus, UserRound } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Goal } from "@/core/contracts";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { EmptyState, ErrorState, LoadingState } from "@/components/feedback/States";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { toast } from "@/core/stores/toast";
import { useUiStore } from "@/core/stores/ui";
import { cn } from "@/core/utils/cn";
import { useActiveProfile } from "@/modules/profile/api";
import { useDeleteGoal, useGoals } from "./api";
import { GoalItem } from "./GoalItem";

type Filter = "active" | "completed" | "all";
const FILTERS: Filter[] = ["active", "completed", "all"];

export function GoalsPage() {
  const { t } = useTranslation();
  const { profile, isLoading: profileLoading, error: profileError } = useActiveProfile();
  const goals = useGoals(profile?.id ?? null);
  const remove = useDeleteGoal();
  const openGoalDialog = useUiStore((s) => s.openGoalDialog);
  const openProfileDialog = useUiStore((s) => s.openProfileDialog);
  const errorMessage = useErrorMessage();
  const [filter, setFilter] = useState<Filter>("active");
  const [toDelete, setToDelete] = useState<Goal | null>(null);

  if (profileLoading) {
    return (
      <Page>
        <LoadingState />
      </Page>
    );
  }

  if (profileError) {
    return (
      <Page>
        <ErrorState error={profileError} />
      </Page>
    );
  }

  if (!profile) {
    return (
      <Page>
        <PageHeader title={t("goals.title")} />
        <EmptyState
          icon={<UserRound />}
          title={t("goals.noProfileTitle")}
          body={t("goals.noProfileBody")}
          action={
            <Button variant="primary" onClick={() => openProfileDialog({ mode: "create" })}>
              <Plus />
              {t("profiles.create")}
            </Button>
          }
        />
      </Page>
    );
  }

  const all = goals.data ?? [];
  const counts = {
    active: all.filter((g) => g.status === "active").length,
    completed: all.filter((g) => g.status === "completed").length,
    all: all.length,
  };
  const visible = filter === "all" ? all : all.filter((g) => g.status === filter);

  return (
    <Page>
      <PageHeader
        title={t("goals.title")}
        subtitle={t("goals.subtitle", { name: profile.characterName })}
        actions={
          <Button variant="primary" onClick={() => openGoalDialog({ mode: "create" })}>
            <Plus />
            {t("goals.create")}
          </Button>
        }
      />

      <div role="tablist" aria-label={t("goals.filters.label")} className="mb-4 flex gap-1">
        {FILTERS.map((f) => (
          <button
            key={f}
            role="tab"
            type="button"
            aria-selected={filter === f}
            onClick={() => setFilter(f)}
            className={cn(
              "flex h-8 items-center gap-2 rounded-full px-3.5 text-[13px] transition-colors duration-(--bn-duration)",
              filter === f
                ? "bg-surface-raised text-fg"
                : "text-fg-secondary hover:bg-surface hover:text-fg",
            )}
          >
            {t(`goals.filters.${f}`)}
            <span className="tabular text-[12px] text-fg-muted">{counts[f]}</span>
          </button>
        ))}
      </div>

      {goals.isLoading ? (
        <LoadingState />
      ) : goals.error ? (
        <ErrorState error={goals.error} onRetry={() => void goals.refetch()} />
      ) : visible.length > 0 ? (
        <ul className="divide-y divide-line-subtle rounded-panel border border-line-subtle bg-surface">
          {visible.map((g) => (
            <GoalItem key={g.id} goal={g} onDelete={() => setToDelete(g)} />
          ))}
        </ul>
      ) : filter === "completed" ? (
        <EmptyState
          icon={<Flag />}
          title={t("goals.emptyCompletedTitle")}
          body={t("goals.emptyCompletedBody")}
        />
      ) : (
        <EmptyState
          icon={<Flag />}
          title={t("goals.emptyActiveTitle")}
          body={t("goals.emptyActiveBody")}
          action={
            <Button variant="primary" onClick={() => openGoalDialog({ mode: "create" })}>
              <Plus />
              {t("goals.create")}
            </Button>
          }
        />
      )}

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={t("goals.deleteTitle")}
        body={t("goals.deleteBody", { title: toDelete?.title ?? "" })}
        confirmLabel={t("common.delete")}
        pending={remove.isPending}
        onConfirm={() => {
          if (!toDelete) return;
          remove.mutate(toDelete.id, {
            onSuccess: () => {
              toast.success(t("goals.toast.deleted"));
              setToDelete(null);
            },
            onError: (e) => toast.error(errorMessage(e)),
          });
        }}
      />
    </Page>
  );
}
