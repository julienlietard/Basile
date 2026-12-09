import { useMemo } from "react";
import type { Build } from "@/core/contracts";
import { useGameOverview } from "@/modules/networth/api";
import { useActiveProfile } from "@/modules/profile/api";
import { useBuilds } from "./api";
import { draftFromEquipment, wearsBuild, type DraftSlots } from "./logic";

/**
 * The gear the active character wears in game, as build slots, and the saved build that is
 * exactly that gear if there is one. `draft` is null while nothing worn is known.
 */
export function useWornBuild(): {
  isLoading: boolean;
  characterName: string | null;
  draft: DraftSlots | null;
  savedAs: Build | null;
} {
  const { profile, isLoading: profileLoading } = useActiveProfile();
  const overview = useGameOverview(profile?.id ?? null);
  const builds = useBuilds();
  const equipment = overview.data?.equipment ?? null;

  return useMemo(() => {
    const draft = equipment ? draftFromEquipment(equipment) : null;
    const usable = draft && Object.keys(draft).length > 0 ? draft : null;
    return {
      isLoading: profileLoading || overview.isLoading || builds.isLoading,
      characterName: profile?.characterName ?? null,
      draft: usable,
      savedAs:
        usable && equipment
          ? ((builds.data ?? []).find((b) => wearsBuild(b, equipment)) ?? null)
          : null,
    };
  }, [equipment, profile, profileLoading, overview.isLoading, builds.isLoading, builds.data]);
}
