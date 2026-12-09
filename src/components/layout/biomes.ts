/** The five biomes of the Royal Continent drawn behind the screens (see Scenery). */
export type Biome = "forest" | "mountains" | "highlands" | "steppe" | "swamp";

/** Which landscape each screen shows. */
export function biomeFor(pathname: string): Biome {
  const section = pathname.split("/")[1] ?? "";
  const map: Record<string, Biome> = {
    "": "highlands",
    goals: "mountains",
    profiles: "forest",
    builds: "mountains",
    progression: "highlands",
    market: "steppe",
    calculator: "swamp",
    "net-worth": "forest",
    settings: "swamp",
    island: "swamp",
    world: "mountains",
    activities: "forest",
  };
  return map[section] ?? "highlands";
}
