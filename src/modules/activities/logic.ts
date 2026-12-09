import type { Activity, ActivityGuide, GuideInput } from "@/core/contracts";
import { ACTIVITIES } from "@/core/contracts";
import { daysUntil } from "@/core/utils/format";
import { fold, parseTags } from "@/modules/builds/logic";

export const TITLE_MAX = 100;
export const SUMMARY_MAX = 280;
export const BODY_MAX = 20_000;
export const SOURCE_MAX = 300;
export const STEP_MAX = 200;
export const STEPS_MAX = 40;
export const TAG_MAX = 24;
export const TAGS_MAX = 8;
export const LINKS_MAX = 20;
/** A guide not checked in game for this long is flagged: patches change the game often. */
export const STALE_DAYS = 90;

/** How activities are grouped on screen (presentation only). */
export const ACTIVITY_FAMILIES = {
  pve: ["solo_dungeon", "group_dungeon", "avalonian_dungeon", "open_world", "roads", "mists"],
  pvp: ["corrupted", "hellgate", "depths", "faction", "ganking", "zvz", "arena"],
  economy: ["gathering", "fishing", "crafting", "trading", "island"],
  other: ["other"],
} as const satisfies Record<string, readonly Activity[]>;
export type ActivityFamily = keyof typeof ACTIVITY_FAMILIES;
export const FAMILIES: ActivityFamily[] = ["pve", "pvp", "economy", "other"];

export function isActivity(value: unknown): value is Activity {
  return typeof value === "string" && (ACTIVITIES as readonly string[]).includes(value);
}

/** Today's local calendar date as `YYYY-MM-DD`. */
export function localToday(now: Date = new Date()): string {
  const pad = (n: number) => String(n).padStart(2, "0");
  return `${now.getFullYear()}-${pad(now.getMonth() + 1)}-${pad(now.getDate())}`;
}

export type Verification = { state: "never" } | { state: "fresh" | "stale"; days: number };

/** How long ago the guide was checked in game, and whether it should be checked again. */
export function verification(verifiedOn: string | null, now: Date = new Date()): Verification {
  const until = verifiedOn ? daysUntil(verifiedOn, now) : null;
  if (until === null) return { state: "never" };
  const days = Math.max(0, -until);
  return { state: days > STALE_DAYS ? "stale" : "fresh", days };
}

export function needsCheck(guide: Pick<ActivityGuide, "verifiedOn">, now?: Date): boolean {
  return verification(guide.verifiedOn, now).state !== "fresh";
}

export interface GuideFilters {
  text: string;
  activity: Activity | null;
  favoritesOnly: boolean;
  toCheckOnly: boolean;
}

/** Every word must appear in the title, summary, tags, text or checklist (accents ignored). */
export function filterGuides(
  guides: ActivityGuide[],
  f: GuideFilters,
  now?: Date,
): ActivityGuide[] {
  const words = fold(f.text).split(/\s+/).filter(Boolean);
  return guides.filter((g) => {
    if (f.activity && g.activity !== f.activity) return false;
    if (f.favoritesOnly && !g.favorite) return false;
    if (f.toCheckOnly && !needsCheck(g, now)) return false;
    if (words.length === 0) return true;
    const haystack = fold(
      [g.title, g.summary ?? "", g.body ?? "", g.source ?? "", ...g.tags, ...g.checklist].join(" "),
    );
    return words.every((w) => haystack.includes(w));
  });
}

export function countByActivity(guides: ActivityGuide[]): Partial<Record<Activity, number>> {
  const counts: Partial<Record<Activity, number>> = {};
  for (const g of guides) counts[g.activity] = (counts[g.activity] ?? 0) + 1;
  return counts;
}

export type BodyBlock =
  | { kind: "heading"; text: string }
  | { kind: "paragraph"; text: string }
  | { kind: "bullets"; items: string[] }
  | { kind: "steps"; items: string[] };

const HEADING = /^#{1,3}\s+(.*)$/;
const BULLET = /^[-*•]\s+(.*)$/;
const STEP = /^\d{1,3}[.)]\s+(.*)$/;

/**
 * Reads the guide's text as simple blocks: `#` headings, `-` bullets, `1.` numbered steps, and
 * paragraphs separated by blank lines. Rendered as plain React elements, never as HTML.
 */
export function parseBody(text: string | null): BodyBlock[] {
  const blocks: BodyBlock[] = [];
  let paragraph: string[] = [];
  const flush = () => {
    if (paragraph.length > 0) blocks.push({ kind: "paragraph", text: paragraph.join("\n") });
    paragraph = [];
  };
  const pushItem = (kind: "bullets" | "steps", item: string) => {
    flush();
    const last = blocks.at(-1);
    if (last && last.kind === kind) last.items.push(item);
    else blocks.push({ kind, items: [item] });
  };
  for (const raw of (text ?? "").split(/\r?\n/)) {
    const line = raw.trim();
    const heading = HEADING.exec(line);
    const bullet = BULLET.exec(line);
    const step = STEP.exec(line);
    if (!line) {
      flush();
      // A blank line also ends a list.
      blocks.push({ kind: "paragraph", text: "" });
    } else if (heading?.[1]) {
      flush();
      blocks.push({ kind: "heading", text: heading[1] });
    } else if (bullet?.[1]) {
      pushItem("bullets", bullet[1]);
    } else if (step?.[1]) {
      pushItem("steps", step[1]);
    } else {
      const last = blocks.at(-1);
      // A line right under a list item continues it.
      if (paragraph.length === 0 && last && (last.kind === "bullets" || last.kind === "steps")) {
        const i = last.items.length - 1;
        last.items[i] = `${last.items[i] ?? ""} ${line}`;
      } else {
        paragraph.push(line);
      }
    }
  }
  flush();
  return blocks.filter((b) => b.kind !== "paragraph" || b.text !== "");
}

export interface GuideFormValues {
  title: string;
  activity: Activity;
  summary: string;
  body: string;
  /** One step per line. */
  checklist: string;
  /** Comma-separated. */
  tags: string;
  buildIds: string[];
  zoneIds: string[];
  source: string;
  verifiedOn: string;
}

export function initialGuideValues(
  guide: ActivityGuide | null,
  activity: Activity = "other",
): GuideFormValues {
  return {
    title: guide?.title ?? "",
    activity: guide?.activity ?? activity,
    summary: guide?.summary ?? "",
    body: guide?.body ?? "",
    checklist: guide?.checklist.join("\n") ?? "",
    tags: guide?.tags.join(", ") ?? "",
    buildIds: guide?.buildIds ?? [],
    zoneIds: guide?.zoneIds ?? [],
    source: guide?.source ?? "",
    verifiedOn: guide?.verifiedOn ?? "",
  };
}

export type GuideFieldError =
  | { key: "required" }
  | { key: "tooLong"; max: number }
  | { key: "tooManyTags" }
  | { key: "tagTooLong" }
  | { key: "tooManySteps"; max: number }
  | { key: "stepTooLong"; max: number }
  | { key: "invalidDate" }
  | { key: "futureDate" };

export type GuideFormErrors = Partial<Record<keyof GuideFormValues, GuideFieldError>>;

const length = (text: string) => [...text].length;
const orNull = (text: string) => (text.trim() ? text.trim() : null);

export function checklistLines(raw: string): string[] {
  return raw
    .split(/\r?\n/)
    .map((l) => l.trim())
    .filter(Boolean);
}

/** Same rules as the backend, checked before sending. */
export function validateGuide(
  v: GuideFormValues,
  now: Date = new Date(),
): { errors: GuideFormErrors; input: GuideInput | null } {
  const errors: GuideFormErrors = {};
  const title = v.title.trim();
  if (!title) errors.title = { key: "required" };
  else if (length(title) > TITLE_MAX) errors.title = { key: "tooLong", max: TITLE_MAX };
  if (length(v.summary.trim()) > SUMMARY_MAX) errors.summary = { key: "tooLong", max: SUMMARY_MAX };
  if (length(v.body.trim()) > BODY_MAX) errors.body = { key: "tooLong", max: BODY_MAX };
  if (length(v.source.trim()) > SOURCE_MAX) errors.source = { key: "tooLong", max: SOURCE_MAX };

  const steps = checklistLines(v.checklist);
  if (steps.length > STEPS_MAX) errors.checklist = { key: "tooManySteps", max: STEPS_MAX };
  else if (steps.some((s) => length(s) > STEP_MAX))
    errors.checklist = { key: "stepTooLong", max: STEP_MAX };

  const tags = parseTags(v.tags);
  if (tags.length > TAGS_MAX) errors.tags = { key: "tooManyTags" };
  else if (tags.some((t) => length(t) > TAG_MAX)) errors.tags = { key: "tagTooLong" };

  const verifiedOn = v.verifiedOn.trim();
  if (verifiedOn) {
    const until = daysUntil(verifiedOn, now);
    if (until === null || !isRealDate(verifiedOn)) errors.verifiedOn = { key: "invalidDate" };
    else if (until > 0) errors.verifiedOn = { key: "futureDate" };
  }

  if (Object.keys(errors).length > 0) return { errors, input: null };
  return {
    errors,
    input: {
      title,
      activity: v.activity,
      summary: orNull(v.summary),
      body: orNull(v.body),
      checklist: steps,
      tags,
      buildIds: v.buildIds.slice(0, LINKS_MAX),
      zoneIds: v.zoneIds.slice(0, LINKS_MAX),
      source: orNull(v.source),
      verifiedOn: verifiedOn || null,
    },
  };
}

function isRealDate(value: string): boolean {
  const [y, m, d] = value.split("-").map(Number) as [number, number, number];
  const date = new Date(Date.UTC(y, m - 1, d));
  return date.getUTCFullYear() === y && date.getUTCMonth() === m - 1 && date.getUTCDate() === d;
}

/** Starting point of a new guide, passed in the navigation state (from a zone or a build). */
export interface GuideStart {
  activity?: Activity;
  zoneIds?: string[];
  buildIds?: string[];
}

const isIdList = (v: unknown) =>
  v === undefined || (Array.isArray(v) && v.every((x) => typeof x === "string"));

export function isGuideStart(state: unknown): state is { guideStart: GuideStart } {
  if (typeof state !== "object" || state === null || !("guideStart" in state)) return false;
  const start: unknown = state.guideStart;
  if (typeof start !== "object" || start === null) return false;
  const s = start as Record<string, unknown>;
  return (
    (s.activity === undefined || isActivity(s.activity)) &&
    isIdList(s.zoneIds) &&
    isIdList(s.buildIds)
  );
}
