import { useState } from "react";
import { Copy, Columns2, MoreHorizontal, Pencil, Star, Trash2 } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import type { Build } from "@/core/contracts";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { MenuContent, MenuItem, MenuRoot, MenuTrigger } from "@/components/ui/Menu";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { toast } from "@/core/stores/toast";
import { cn } from "@/core/utils/cn";
import { useDeleteBuild, useDuplicateBuild, useSetBuildFavorite } from "./api";
import { NAME_MAX } from "./logic";

export function FavoriteButton({ build }: { build: Build }) {
  const { t } = useTranslation();
  const setFavorite = useSetBuildFavorite();
  const errorMessage = useErrorMessage();
  const label = t(build.favorite ? "builds.unfavorite" : "builds.favorite");
  return (
    <Button
      variant="ghost"
      size="icon"
      aria-label={`${label} — ${build.name}`}
      aria-pressed={build.favorite}
      title={label}
      disabled={setFavorite.isPending}
      onClick={() =>
        setFavorite.mutate(
          { id: build.id, favorite: !build.favorite },
          { onError: (e) => toast.error(errorMessage(e)) },
        )
      }
    >
      <Star className={cn(build.favorite && "fill-current text-secondary")} />
    </Button>
  );
}

/** Edit / duplicate / compare / delete, as a "more actions" menu. */
export function BuildMenu({ build, onDeleted }: { build: Build; onDeleted?: () => void }) {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const duplicate = useDuplicateBuild();
  const remove = useDeleteBuild();
  const errorMessage = useErrorMessage();
  const [confirming, setConfirming] = useState(false);

  const copyName = () => {
    const suffixed = t("builds.copyName", { name: build.name });
    if ([...suffixed].length <= NAME_MAX) return suffixed;
    // Keep the suffix visible: shorten the original name instead.
    const extra = [...suffixed].length - NAME_MAX;
    return t("builds.copyName", { name: [...build.name].slice(0, -extra - 1).join("") + "…" });
  };

  return (
    <>
      <MenuRoot>
        <MenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`${t("common.moreActions")} — ${build.name}`}
          >
            <MoreHorizontal />
          </Button>
        </MenuTrigger>
        <MenuContent>
          <MenuItem icon={<Pencil />} onSelect={() => void navigate(`/builds/${build.id}/edit`)}>
            {t("common.edit")}
          </MenuItem>
          <MenuItem
            icon={<Copy />}
            onSelect={() =>
              duplicate.mutate(
                { id: build.id, name: copyName() },
                {
                  onSuccess: (copy) => {
                    toast.success(t("builds.toast.duplicated"));
                    void navigate(`/builds/${copy.id}`);
                  },
                  onError: (e) => toast.error(errorMessage(e)),
                },
              )
            }
          >
            {t("builds.duplicate")}
          </MenuItem>
          <MenuItem
            icon={<Columns2 />}
            onSelect={() => void navigate(`/builds/compare?a=${encodeURIComponent(build.id)}`)}
          >
            {t("builds.compareAction")}
          </MenuItem>
          <MenuItem icon={<Trash2 />} tone="danger" onSelect={() => setConfirming(true)}>
            {t("common.delete")}
          </MenuItem>
        </MenuContent>
      </MenuRoot>
      <ConfirmDialog
        open={confirming}
        onOpenChange={setConfirming}
        title={t("builds.deleteTitle")}
        body={t("builds.deleteBody", { name: build.name })}
        confirmLabel={t("common.delete")}
        pending={remove.isPending}
        onConfirm={() =>
          remove.mutate(build.id, {
            onSuccess: () => {
              toast.success(t("builds.toast.deleted"));
              onDeleted?.();
            },
            onError: (e) => toast.error(errorMessage(e)),
            onSettled: () => setConfirming(false),
          })
        }
      />
    </>
  );
}
