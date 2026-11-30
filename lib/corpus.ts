import { dateValue } from "@/lib/dates";
import type { MemoryCard } from "@/lib/memories";

/** Keeps one line to one line: no line breaks or "|" from the family's words. */
function flat(text: string | null | undefined): string {
  return (text ?? "").replace(/[\r\n]+/g, " / ").replace(/\|/g, "/").replace(/\s+/g, " ").trim();
}

/**
 * The memories as the AI reads them for "Ask": one line each, oldest first, the undated ones
 * last. The family's own words come first; the AI's note on a photo comes last.
 */
export function memoryLine(card: MemoryCard): string {
  const date = dateValue(card) ? `${card.approx ? "~" : ""}${dateValue(card)}` : "no date";
  const words = [card.title, card.text].map(flat).filter(Boolean).join(": ");
  return [
    `[${card.id}] ${date}`,
    flat(card.placeName) || "-",
    card.people.map((person) => person.name).join(", ") || "-",
    card.kind,
    words || "-",
    card.tags.join(", ") || "-",
    flat(card.aiNote) || "-",
  ].join(" | ");
}

/** Up to `maxChars` of lines (about a quarter as many tokens); the newest additions win if cut. */
export function buildCorpus(cards: MemoryCard[], maxChars = 600_000): string {
  const lines = cards.map(memoryLine);
  let total = lines.reduce((sum, line) => sum + line.length + 1, 0);
  if (total <= maxChars) return lines.join("\n");
  // Too many: drop the oldest-added first, keep the timeline order of the rest.
  const byAdded = cards
    .map((card, index) => ({ index, at: card.createdAt.getTime() }))
    .sort((a, b) => a.at - b.at);
  const dropped = new Set<number>();
  for (const { index } of byAdded) {
    if (total <= maxChars) break;
    dropped.add(index);
    total -= lines[index].length + 1;
  }
  return lines.filter((_, index) => !dropped.has(index)).join("\n");
}
