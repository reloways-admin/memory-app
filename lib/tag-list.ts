/**
 * A memory's keywords are written in the language of whoever brought it (the AI's suggestions, or
 * typed by hand). They are translated as one list, joined by commas, and split again to show.
 * No server parts here: the memory page splits a translation it just made (components/Translate.tsx).
 */
export function tagsText(tags: string[]): string {
  return tags
    .map((tag) => tag.trim())
    .filter(Boolean)
    .join(", ");
}

/** The keywords of a translated list (tagsText), each once, at most eight. */
export function tagsFrom(text: string): string[] {
  const seen = new Set<string>();
  const out: string[] = [];
  for (const part of text.split(/[,،、，\n]/)) {
    const tag = part.trim().replace(/[.;]+$/, "").trim();
    if (!tag || seen.has(tag.toLowerCase())) continue;
    seen.add(tag.toLowerCase());
    out.push(tag);
  }
  return out.slice(0, 8);
}
