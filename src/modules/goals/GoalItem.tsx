import { Check, MoreHorizontal, Pencil, RotateCcw, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Goal } from "@/core/contracts";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { MenuContent, MenuItem, MenuRoot, MenuSeparator, MenuTrigger } from "@/components/ui/Menu";
import { Progress } from "@/components/ui/Progress";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { toast } from "@/core/stores/toast";
import { useUiStore } from "@/core/stores/ui";
import { cn } from "@/core/utils/cn";
import {
  daysUntil,
  formatCalendarDate,
  formatDateTime,
  formatNumber,
  progressRatio,
} from "@/core/utils/format";
import { useSetGoalStatus } from "./api";

export function DueLabel({ dueDate }: { dueDate: string }) {
  const { t, i18n } = useTranslation();
  const days = daysUntil(dueDate);
  const date = formatCalendarDate(dueDate, i18n.language);
  if (days === null || date === null) return null;
  if (days < 0) return <Badge tone="danger">{t("goals.overdue")}</Badge>;
  const relative = days === 0 ? t("goals.dueToday") : t("goals.dueInDays", { count: days });
  return (
    <span
      className={cn("text-[12.5px]", days <= 3 ? "text-warning" : "text-fg-muted")}
      title={t("goals.due", { date })}
    >
      {relative}
    </span>
  );
}

export function GoalProgress({ goal, compact = false }: { goal: Goal; compact?: boolean }) {
  const { t, i18n } = useTranslation();
  const ratio = progressRatio(goal.progressCurrent, goal.progressTarget);
  if (ratio === null) return null;
  const label = t("goals.progress", {
    current: formatNumber(goal.progressCurrent, i18n.language) ?? "",
    target: formatNumber(goal.progressTarget, i18n.language) ?? "",
  });
  return (
    <div className={cn("flex items-center gap-3", compact ? "mt-2" : "mt-3")}>
      <Progress
        value={ratio}
        label={label}
        tone={goal.status === "completed" ? "success" : "primary"}
        className="max-w-72"
      />
      <span className="tabular text-[12.5px] whitespace-nowrap text-fg-secondary">{label}</span>
    </div>
  );
}

export function GoalItem({ goal, onDelete }: { goal: Goal; onDelete: () => void }) {
  const { t, i18n } = useTranslation();
  const openGoalDialog = useUiStore((s) => s.openGoalDialog);
  const setStatus = useSetGoalStatus();
  const errorMessage = useErrorMessage();
  const completed = goal.status === "completed";

  const toggle = () =>
    setStatus.mutate(
      { id: goal.id, status: completed ? "active" : "completed" },
      {
        onSuccess: () =>
          toast.success(t(completed ? "goals.toast.reopened" : "goals.toast.completed")),
        onError: (e) => toast.error(errorMessage(e)),
      },
    );

  return (
    <li className="group flex items-start gap-4 px-5 py-4">
      <button
        type="button"
        onClick={toggle}
        disabled={setStatus.isPending}
        aria-label={completed ? t("goals.reopen") : t("goals.complete")}
        title={completed ? t("goals.reopen") : t("goals.complete")}
        className={cn(
          "mt-0.5 flex size-5 shrink-0 items-center justify-center rounded-full border transition-colors duration-(--bn-duration)",
          completed
            ? "border-success bg-success text-bg"
            : "border-fg-muted/70 text-transparent hover:border-success hover:text-success",
        )}
      >
        <Check className="size-3" strokeWidth={3} />
      </button>
      <div className="min-w-0 flex-1">
        <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
          <p
            className={cn(
              "text-[14.5px] font-medium",
              completed ? "text-fg-secondary line-through decoration-fg-muted" : "text-fg",
            )}
            data-selectable
          >
            {goal.title}
          </p>
          <Badge>{t(`categories.${goal.category}`)}</Badge>
          {!completed && goal.dueDate && <DueLabel dueDate={goal.dueDate} />}
        </div>
        {goal.description && (
          <p
            className="mt-1 max-w-[72ch] text-[13px] whitespace-pre-line text-fg-secondary"
            data-selectable
          >
            {goal.description}
          </p>
        )}
        <GoalProgress goal={goal} />
        {completed && goal.completedAt && (
          <p className="mt-1.5 text-[12px] text-fg-muted">
            {t("goals.completedOn", {
              date: formatDateTime(goal.completedAt, i18n.language) ?? "",
            })}
          </p>
        )}
      </div>
      <MenuRoot>
        <MenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`${t("common.moreActions")} : ${goal.title}`}
          >
            <MoreHorizontal />
          </Button>
        </MenuTrigger>
        <MenuContent>
          <MenuItem icon={<Pencil />} onSelect={() => openGoalDialog({ mode: "edit", goal })}>
            {t("common.edit")}
          </MenuItem>
          <MenuItem icon={completed ? <RotateCcw /> : <Check />} onSelect={toggle}>
            {completed ? t("goals.reopen") : t("goals.complete")}
          </MenuItem>
          <MenuSeparator />
          <MenuItem icon={<Trash2 />} tone="danger" onSelect={onDelete}>
            {t("common.delete")}
          </MenuItem>
        </MenuContent>
      </MenuRoot>
    </li>
  );
}
