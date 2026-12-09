import { useState } from "react";
import { MoreHorizontal, Pencil, Plus, Trash2, UserRound } from "lucide-react";
import { useTranslation } from "react-i18next";
import type { Profile } from "@/core/contracts";
import { Page, PageHeader } from "@/components/layout/PageHeader";
import { Badge } from "@/components/ui/Badge";
import { Button } from "@/components/ui/Button";
import { ConfirmDialog } from "@/components/ui/Dialog";
import { MenuContent, MenuItem, MenuRoot, MenuSeparator, MenuTrigger } from "@/components/ui/Menu";
import { EmptyState, ErrorState, LoadingState } from "@/components/feedback/States";
import { useErrorMessage } from "@/components/feedback/useErrorMessage";
import { toast } from "@/core/stores/toast";
import { useUiStore } from "@/core/stores/ui";
import { formatDateTime } from "@/core/utils/format";
import { useSetActiveProfile, useSettings } from "@/modules/settings/api";
import { DetectedCharacters } from "@/modules/character/DetectedCharacters";
import { CharacterMedallion, GuildEmblem } from "@/modules/character/visuals";
import { useDeleteProfile, useProfiles } from "./api";

function ProfileRow({
  profile,
  active,
  onDelete,
}: {
  profile: Profile;
  active: boolean;
  onDelete: () => void;
}) {
  const { t, i18n } = useTranslation();
  const openProfileDialog = useUiStore((s) => s.openProfileDialog);
  const setActive = useSetActiveProfile();
  const errorMessage = useErrorMessage();
  const details = [profile.guildName, t(`regions.${profile.region}`)].filter(Boolean).join(", ");

  return (
    <li className="flex items-center gap-4 px-5 py-4">
      <CharacterMedallion name={profile.characterName} size={48} />
      <div className="min-w-0 flex-1">
        <div className="flex items-center gap-2">
          <p className="truncate text-[15px] font-medium text-fg" data-selectable>
            {profile.characterName}
          </p>
          {active && <Badge tone="primary">{t("profiles.active")}</Badge>}
        </div>
        <p className="mt-0.5 flex items-center gap-1.5 text-[13px] text-fg-secondary">
          {profile.guildName && <GuildEmblem name={profile.guildName} size={15} />}
          <span className="truncate">{details}</span>
        </p>
        <p className="mt-0.5 text-[12px] text-fg-muted">
          {t(
            profile.dataOrigin === "albion_gameinfo"
              ? "profiles.origin.albion_gameinfo"
              : "profiles.origin.manual",
          )}
          ,{" "}
          {t("profiles.createdOn", {
            date: formatDateTime(profile.createdAt, i18n.language) ?? "",
          })}
        </p>
      </div>
      {!active && (
        <Button
          size="sm"
          disabled={setActive.isPending}
          onClick={() =>
            setActive.mutate(profile.id, {
              onSuccess: () =>
                toast.success(t("profiles.toast.activated", { name: profile.characterName })),
              onError: (e) => toast.error(errorMessage(e)),
            })
          }
        >
          {t("profiles.setActive")}
        </Button>
      )}
      <MenuRoot>
        <MenuTrigger asChild>
          <Button
            variant="ghost"
            size="icon"
            aria-label={`${t("common.moreActions")} : ${profile.characterName}`}
          >
            <MoreHorizontal />
          </Button>
        </MenuTrigger>
        <MenuContent>
          <MenuItem icon={<Pencil />} onSelect={() => openProfileDialog({ mode: "edit", profile })}>
            {t("common.edit")}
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

export function ProfilesPage() {
  const { t } = useTranslation();
  const profiles = useProfiles();
  const settings = useSettings();
  const openProfileDialog = useUiStore((s) => s.openProfileDialog);
  const remove = useDeleteProfile();
  const errorMessage = useErrorMessage();
  const [toDelete, setToDelete] = useState<Profile | null>(null);

  const createButton = (
    <Button variant="primary" onClick={() => openProfileDialog({ mode: "create" })}>
      <Plus />
      {t("profiles.create")}
    </Button>
  );

  return (
    <Page>
      <PageHeader
        title={t("profiles.title")}
        subtitle={t("profiles.subtitle")}
        actions={(profiles.data?.length ?? 0) > 0 ? createButton : undefined}
      />
      <DetectedCharacters className="mb-6" />
      {profiles.isLoading ? (
        <LoadingState />
      ) : profiles.error ? (
        <ErrorState error={profiles.error} onRetry={() => void profiles.refetch()} />
      ) : profiles.data && profiles.data.length > 0 ? (
        <ul className="divide-y divide-line-subtle rounded-panel border border-line-subtle bg-surface">
          {profiles.data.map((p) => (
            <ProfileRow
              key={p.id}
              profile={p}
              active={p.id === settings.data?.activeProfileId}
              onDelete={() => setToDelete(p)}
            />
          ))}
        </ul>
      ) : (
        <EmptyState
          icon={<UserRound />}
          title={t("profiles.emptyTitle")}
          body={t("profiles.emptyBody")}
          action={createButton}
        />
      )}

      <ConfirmDialog
        open={toDelete !== null}
        onOpenChange={(o) => !o && setToDelete(null)}
        title={t("profiles.deleteTitle", { name: toDelete?.characterName ?? "" })}
        body={t("profiles.deleteBody")}
        confirmLabel={t("common.delete")}
        pending={remove.isPending}
        onConfirm={() => {
          if (!toDelete) return;
          remove.mutate(toDelete.id, {
            onSuccess: () => {
              toast.success(t("profiles.toast.deleted"));
              setToDelete(null);
            },
            onError: (e) => toast.error(errorMessage(e)),
          });
        }}
      />
    </Page>
  );
}
