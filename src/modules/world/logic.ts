import type { MapLink, MapZone, ZoneRegion } from "@/core/contracts";
import { fold } from "@/modules/builds/logic";

export type MapScope = ZoneRegion | "all";

export interface ViewBox {
  x: number;
  y: number;
  width: number;
  height: number;
}

/** Screen position of a zone: the game's north (+y) is drawn at the top. */
export function project(zone: Pick<MapZone, "x" | "y">): { x: number; y: number } {
  return { x: zone.x, y: -zone.y };
}

/** Frame around the zones of a scope, with a margin; `null` when there is none. */
export function viewBoxFor(zones: MapZone[], scope: MapScope, margin = 18): ViewBox | null {
  const shown = zones.filter((z) => scope === "all" || z.region === scope).map(project);
  if (shown.length === 0) return null;
  const xs = shown.map((p) => p.x);
  const ys = shown.map((p) => p.y);
  const minX = Math.min(...xs) - margin;
  const minY = Math.min(...ys) - margin;
  return {
    x: minX,
    y: minY,
    width: Math.max(...xs) + margin - minX,
    height: Math.max(...ys) + margin - minY,
  };
}

/** Zones whose name contains every word (accents and case ignored), best matches first. */
export function searchZones(zones: MapZone[], text: string, limit = 8): MapZone[] {
  const words = fold(text).split(/\s+/).filter(Boolean);
  if (words.length === 0) return [];
  const hits = zones.filter((z) => {
    const name = fold(z.name);
    return words.every((w) => name.includes(w));
  });
  const first = words[0] ?? "";
  return hits
    .sort((a, b) => {
      const sa = fold(a.name).startsWith(first) ? 0 : 1;
      const sb = fold(b.name).startsWith(first) ? 0 : 1;
      return sa - sb || a.name.localeCompare(b.name);
    })
    .slice(0, limit);
}

/** Zones directly connected to one zone, by name. */
export function neighbours(
  zoneId: string,
  zones: MapZone[],
  links: MapLink[],
): { zone: MapZone; kind: MapLink["kind"] }[] {
  const byId = new Map(zones.map((z) => [z.zoneId, z]));
  return links
    .filter((l) => l.a === zoneId || l.b === zoneId)
    .map((l) => ({ zone: byId.get(l.a === zoneId ? l.b : l.a), kind: l.kind }))
    .filter((n): n is { zone: MapZone; kind: MapLink["kind"] } => n.zone !== undefined)
    .sort((x, y) => x.zone.name.localeCompare(y.zone.name));
}

/** Consecutive zone pairs of a route, to draw it. */
export function routePairs(ids: string[]): [string, string][] {
  return ids.slice(1).map((id, i) => [ids[i] as string, id]);
}

/** Zone to open on arrival, passed in the navigation state (`{ zoneId }`). */
export function zoneFromState(state: unknown): string | null {
  if (typeof state !== "object" || state === null || !("zoneId" in state)) return null;
  return typeof state.zoneId === "string" ? state.zoneId : null;
}
