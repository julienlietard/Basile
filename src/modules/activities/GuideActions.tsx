import { useState } from "react";
import { Star, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { ActivityGuide } from "@/core/contracts";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { toast } from "@/core/stores/toast";
import { cn } from "@/core/utils/cn";
import { useDeleteGuide, useSetGuideFavorite } from "./api";

export function FavoriteGuideButton({ guide }: { guide: ActivityGuide }) {
  const { t } = useTranslation();
  const setFavorite = useSetGuideFavorite();
  const errorMessage = useErrorMessage();
  const label = t(guide.favorite ? "activities.unfavorite" : "activities.favorite");
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={`${label} — ${guide.title}`}
      aria-pressed={guide.favorite}
      title={label}
      disabled={setFavorite.isPending}
      onClick={() =>
        setFavorite.mutate(
          { id: guide.id, favorite: !guide.favorite },
          { onError: (e) => toast.error(errorMessage(e)) },
        )
      }
    >
      <Star className={cn(guide.favorite && "fill-current text-secondary")} />
    </Button>
  );
}

export function DeleteGuideButton({
  guide,
  onDeleted,
}: {
  guide: ActivityGuide;
  onDeleted: () => void;
}) {
  const { t } = useTranslation();
  const remove = useDeleteGuide();
  const errorMessage = useErrorMessage();
  const [confirming, setConfirming] = useState(false);
  return (
    <>
      <Button
        variant="ghost"
        size="icon"
        aria-label={`${t("common.delete")} — ${guide.title}`}
        title={t("common.delete")}
        onClick={() => setConfirming(true)}
      >
        <Trash2 />
      </Button>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t("activities.deleteTitle")}
        body={t("activities.deleteBody", { title: guide.title })}
        confirmLabel={t("common.delete")}
        pending={remove.isPending}
        onConfirm={() =>
          remove.mutate(guide.id, {
            onSuccess: () => {
              toast.success(t("activities.toast.deleted"));
              onDeleted();
            },
            onError: (e) => toast.error(errorMessage(e)),
            onSettled: () => setConfirming(false),
          })
        }
      />
    </>
  );
}
