// Helpers behind the guild emblem (kept apart from the components for fast refresh).

/** Up to two letters standing for a name: initials of the first two words, else its start. */
export function monogram(name: string): string {
  const words = name
    .trim()
    .split(/[\s_-]+/u)
    .filter(Boolean);
  const letters =
    words.length >= 2
      ? words
          .slice(0, 2)
          .map((w) => [...w][0] ?? "")
          .join("")
      : [...(words[0] ?? "")].slice(0, 2).join("");
  return letters.toLocaleUpperCase();
}

/** Stable series colour (1–8) for a name, so a guild keeps its colour everywhere. */
export function nameColor(name: string): string {
  let hash = 0;
  for (const char of name) hash = (hash * 31 + (char.codePointAt(0) ?? 0)) >>> 0;
  return `var(--bn-series-${(hash % 8) + 1})`;
}
