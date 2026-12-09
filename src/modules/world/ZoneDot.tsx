import type { ZonePvp } from "@/core/contracts";
import { cn } from "@/core/utils/cn";

const ZONE_BG: Record<ZonePvp, string> = {
  city: "bg-zone-city",
  safe: "bg-zone-safe",
  yellow: "bg-zone-yellow",
  red: "bg-zone-red",
  black: "bg-zone-black ring-1 ring-zone-black-ring",
};

/** The zone's PvP colour, as a small dot next to its name. */
export function ZoneDot({ pvp, className }: { pvp: ZonePvp; className?: string }) {
  return (
    <span
      aria-hidden
      className={cn("inline-block size-2.5 shrink-0 rounded-full", ZONE_BG[pvp], className)}
    />
  );
}
