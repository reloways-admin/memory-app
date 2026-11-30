import { createHash } from "node:crypto";
import { and, eq, inArray, or } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { comments, memories, notes, translations } from "@/lib/db/schema";
import type { Lang } from "@/lib/dates";
import { guessLang } from "@/lib/lang-guess";

export { guessLang };

/**
 * Every text the family writes can be read in Hebrew, German and English. A translation is
 * made once (by Claude, lib/ai/translate.ts) and kept for everyone; when the text changes, its
 * hash no longer matches and it is made again.
 */
export type TextKind = "memory.title" | "memory.text" | "comment" | "note";
export type TextRef = { kind: TextKind; id: string };

export function refKey(ref: TextRef): string {
  return `${ref.kind}:${ref.id}`;
}

export function hashText(text: string): string {
  return createHash("sha1").update(text).digest("hex");
}

/** The current texts behind the refs (empty ones left out). */
export async function sourceTexts(db: Db, refs: TextRef[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const memoryIds = [...new Set(refs.filter((r) => r.kind.startsWith("memory.")).map((r) => r.id))];
  const commentIds = refs.filter((r) => r.kind === "comment").map((r) => r.id);
  const noteIds = refs.filter((r) => r.kind === "note").map((r) => r.id);
  const [m, c, n] = await Promise.all([
    memoryIds.length
      ? db.select({ id: memories.id, title: memories.title, text: memories.text }).from(memories).where(inArray(memories.id, memoryIds))
      : Promise.resolve([]),
    commentIds.length
      ? db.select({ id: comments.id, text: comments.text }).from(comments).where(inArray(comments.id, commentIds))
      : Promise.resolve([]),
    noteIds.length ? db.select({ id: notes.id, text: notes.text }).from(notes).where(inArray(notes.id, noteIds)) : Promise.resolve([]),
  ]);
  const wanted = new Set(refs.map(refKey));
  for (const row of m) {
    if (row.title?.trim() && wanted.has(`memory.title:${row.id}`)) out.set(`memory.title:${row.id}`, row.title);
    if (row.text.trim() && wanted.has(`memory.text:${row.id}`)) out.set(`memory.text:${row.id}`, row.text);
  }
  for (const row of c) if (row.text.trim()) out.set(`comment:${row.id}`, row.text);
  for (const row of n) if (row.text.trim()) out.set(`note:${row.id}`, row.text);
  return out;
}

/**
 * Translations already kept for these texts in `lang`, still matching the text. A text that is
 * already in `lang` maps to itself. No call to Claude.
 */
export async function cachedTranslations(db: Db, refs: TextRef[], lang: Lang): Promise<Map<string, string>> {
  const result = new Map<string, string>();
  if (refs.length === 0) return result;
  const sources = await sourceTexts(db, refs);
  const conditions = refs.map((ref) => and(eq(translations.kind, ref.kind), eq(translations.sourceId, ref.id)));
  const rows = await db
    .select()
    .from(translations)
    .where(and(eq(translations.lang, lang), or(...conditions)));
  for (const row of rows) {
    const key = `${row.kind}:${row.sourceId}`;
    const source = sources.get(key);
    if (source !== undefined && row.sourceHash === hashText(source)) result.set(key, row.text);
  }
  for (const [key, source] of sources) {
    if (!result.has(key) && guessLang(source) === lang) result.set(key, source);
  }
  return result;
}

export async function saveTranslations(
  db: Db,
  items: { ref: TextRef; source: string; text: string; sourceLang: string | null }[],
  lang: Lang,
): Promise<void> {
  for (const item of items) {
    await db
      .insert(translations)
      .values({
        kind: item.ref.kind,
        sourceId: item.ref.id,
        lang,
        sourceHash: hashText(item.source),
        sourceLang: item.sourceLang,
        text: item.text,
      })
      .onConflictDoUpdate({
        target: [translations.kind, translations.sourceId, translations.lang],
        set: { sourceHash: hashText(item.source), sourceLang: item.sourceLang, text: item.text, createdAt: new Date() },
      });
  }
}

/** The refs for the texts of memory cards (titles and words). */
export function cardRefs(cards: { id: string; title: string | null; text: string }[]): TextRef[] {
  const refs: TextRef[] = [];
  for (const card of cards) {
    if (card.title?.trim()) refs.push({ kind: "memory.title", id: card.id });
    if (card.text.trim()) refs.push({ kind: "memory.text", id: card.id });
  }
  return refs;
}

/** Cards with their texts swapped for kept translations, where there are any. */
export function applyToCards<T extends { id: string; title: string | null; text: string }>(cards: T[], map: Map<string, string>): T[] {
  return cards.map((card) => ({
    ...card,
    title: map.get(`memory.title:${card.id}`) ?? card.title,
    text: map.get(`memory.text:${card.id}`) ?? card.text,
  }));
}
