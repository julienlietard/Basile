import { Check, ChevronsUpDown, Plus, Users } from "lucide-react";
import { useTranslation } from "react-i18next";
import { useNavigate } from "react-router";
import {
  MenuContent,
  MenuItem,
  MenuLabel,
  MenuRoot,
  MenuSeparator,
  MenuTrigger,
} from "@/components/ui/Menu";
import { useUiStore } from "@/core/stores/ui";
import { toast } from "@/core/stores/toast";
import { CharacterMedallion } from "@/modules/character/visuals";
import { useActiveProfile, useProfiles } from "@/modules/profile/api";
import { useSetActiveProfile } from "@/modules/settings/api";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";

export function ProfileSwitcher() {
  const { t } = useTranslation();
  const navigate = useNavigate();
  const profiles = useProfiles();
  const { profile: active } = useActiveProfile();
  const setActive = useSetActiveProfile();
  const openProfileDialog = useUiStore((s) => s.openProfileDialog);
  const errorMessage = useErrorMessage();

  return (
    <MenuRoot>
      <MenuTrigger asChild>
        <button
          type="button"
          aria-label={t("profileSwitcher.label")}
          className="group flex w-full items-center gap-2.5 rounded-control border border-line-subtle bg-surface px-2.5 py-2 text-left shadow-panel transition-colors duration-(--bn-duration) hover:bg-surface-hover data-[state=open]:bg-surface-hover"
        >
          {active ? (
            <CharacterMedallion name={active.characterName} size={34} />
          ) : (
            <span
              aria-hidden
              className="flex size-8 shrink-0 items-center justify-center rounded-full bg-primary-soft text-primary"
            >
              <Users className="size-4" />
            </span>
          )}
          <span className="min-w-0 flex-1">
            <span className="block truncate text-[13px] font-medium text-fg">
              {active ? active.characterName : t("profileSwitcher.none")}
            </span>
            <span className="block truncate text-[12px] text-fg-muted">
              {active ? t(`regions.${active.region}`) : t("profileSwitcher.noneHint")}
            </span>
          </span>
          <ChevronsUpDown className="size-4 shrink-0 text-fg-muted" aria-hidden />
        </button>
      </MenuTrigger>
      <MenuContent align="start" className="w-[calc(var(--bn-sidebar-width)-24px)]">
        {(profiles.data?.length ?? 0) > 0 && <MenuLabel>{t("profileSwitcher.label")}</MenuLabel>}
        {profiles.data?.map((p) => (
          <MenuItem
            key={p.id}
            icon={<Check className={p.id === active?.id ? "opacity-100" : "opacity-0"} />}
            onSelect={() => {
              if (p.id === active?.id) return;
              setActive.mutate(p.id, {
                onSuccess: () =>
                  toast.success(t("profiles.toast.activated", { name: p.characterName })),
                onError: (e) => toast.error(errorMessage(e)),
              });
            }}
          >
            <span className="truncate">{p.characterName}</span>
            <span className="ml-auto pl-2 text-[12px] text-fg-muted">
              {t(`regions.${p.region}`)}
            </span>
          </MenuItem>
        ))}
        {(profiles.data?.length ?? 0) > 0 && <MenuSeparator />}
        <MenuItem icon={<Plus />} onSelect={() => openProfileDialog({ mode: "create" })}>
          {t("profileSwitcher.create")}
        </MenuItem>
        <MenuItem icon={<Users />} onSelect={() => void navigate("/profiles")}>
          {t("profileSwitcher.manage")}
        </MenuItem>
      </MenuContent>
    </MenuRoot>
  );
}
