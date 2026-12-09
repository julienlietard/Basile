import { useTranslation } from "react-i18next";
import type { Profile } from "@/core/contracts";
import { useGameOverview } from "@/modules/networth/api";
import { CharacterMedallion, GuildEmblem, VitalBar, WornGear } from "./visuals";

/**
 * Head of the home page: the character as the game shows it. Medallion, name, guild emblem,
 * then, when the capture saw them, health, energy and the equipment worn.
 */
export function CharacterHero({ profile }: { profile: Profile }) {
  const { t } = useTranslation();
  const game = useGameOverview(profile.id);
  const equipment = game.data?.equipment ?? null;
  const vitals = game.data?.character?.vitals ?? null;
  const weapon = equipment?.items.find((i) => i.slot === "main_hand")?.item?.itemId ?? null;

  return (
    <div className="flex min-w-0 flex-1 flex-wrap items-center gap-x-7 gap-y-5">
      <CharacterMedallion name={profile.characterName} itemId={weapon} size={104} />
      <div className="min-w-0 flex-1">
        <p className="text-[13px] text-fg-muted">{t("dashboard.title")}</p>
        <h1
          className="mt-1 truncate font-display text-[44px] leading-[1.05] font-medium text-fg"
          data-selectable
        >
          {profile.characterName}
        </h1>
        <p className="mt-2 flex items-center gap-2 text-sm text-fg-secondary">
          {profile.guildName && <GuildEmblem name={profile.guildName} size={20} />}
          <span className="truncate">
            {[profile.guildName, t(`regions.${profile.region}`)].filter(Boolean).join(", ")}
          </span>
        </p>
        {vitals && (
          <div className="mt-4 grid max-w-[340px] gap-1.5">
            <VitalBar kind="health" value={vitals.health} max={vitals.healthMax} />
            <VitalBar kind="energy" value={vitals.energy} max={vitals.energyMax} />
          </div>
        )}
      </div>
      {equipment && equipment.items.length > 0 && <WornGear equipment={equipment} />}
    </div>
  );
}
