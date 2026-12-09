import { useTranslation } from "react-i18next";
import { ZONE_BIOMES, type MapZone } from "@/core/contracts";

function isBiome(key: string | null): key is (typeof ZONE_BIOMES)[number] {
  return key !== null && (ZONE_BIOMES as readonly string[]).includes(key);
}

/** "Zone rouge, T6, Forêt": what a zone is, in words. */
export function useZoneFacts() {
  const { t } = useTranslation();
  return (z: Pick<MapZone, "pvp" | "tier" | "biome">) =>
    [
      t(`world.pvp.${z.pvp}`),
      z.tier !== null ? t("world.tier", { tier: z.tier }) : null,
      isBiome(z.biome) ? t(`world.biomes.${z.biome}`) : null,
    ]
      .filter(Boolean)
      .join(", ");
}
