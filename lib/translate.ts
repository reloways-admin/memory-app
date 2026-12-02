import { createHash } from "node:crypto";
import { and, eq, inArray, or } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { comments, memories, notes, people, places, translations } from "@/lib/db/schema";
import type { Lang } from "@/lib/dates";
import { guessLang } from "@/lib/lang-guess";
import { getSettings } from "@/lib/memories";
import { nameFor } from "@/lib/names";

export { guessLang };

/**
 * Every text the family writes can be read in Hebrew, German and English. A translation is
 * made once (by the AI, lib/ai: translateBatch) and kept for everyone; when the text changes, its
 * hash no longer matches and it is made again. New texts are translated into all three languages
 * right after they are saved (lib/translate-run.ts); older ones the first time someone reads them.
 */
/** memory.transcript: what is said in a recording, written down (shown with its original a tap away). */
export type TextKind = "memory.title" | "memory.text" | "memory.transcript" | "comment" | "note" | "person.relation" | "person.about" | "place.about";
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
  const personIds = [...new Set(refs.filter((r) => r.kind.startsWith("person.")).map((r) => r.id))];
  const placeIds = refs.filter((r) => r.kind === "place.about").map((r) => r.id);
  const [m, c, n, pe, pl] = await Promise.all([
    memoryIds.length
      ? db.select({ id: memories.id, title: memories.title, text: memories.text, transcript: memories.transcript }).from(memories).where(inArray(memories.id, memoryIds))
      : Promise.resolve([]),
    commentIds.length
      ? db.select({ id: comments.id, text: comments.text }).from(comments).where(inArray(comments.id, commentIds))
      : Promise.resolve([]),
    noteIds.length ? db.select({ id: notes.id, text: notes.text }).from(notes).where(inArray(notes.id, noteIds)) : Promise.resolve([]),
    personIds.length
      ? db.select({ id: people.id, relation: people.relation, about: people.about }).from(people).where(inArray(people.id, personIds))
      : Promise.resolve([]),
    placeIds.length ? db.select({ id: places.id, about: places.about }).from(places).where(inArray(places.id, placeIds)) : Promise.resolve([]),
  ]);
  const wanted = new Set(refs.map(refKey));
  for (const row of m) {
    if (row.title?.trim() && wanted.has(`memory.title:${row.id}`)) out.set(`memory.title:${row.id}`, row.title);
    if (row.text.trim() && wanted.has(`memory.text:${row.id}`)) out.set(`memory.text:${row.id}`, row.text);
    if (row.transcript?.trim() && wanted.has(`memory.transcript:${row.id}`)) out.set(`memory.transcript:${row.id}`, row.transcript);
  }
  for (const row of c) if (row.text.trim()) out.set(`comment:${row.id}`, row.text);
  for (const row of n) if (row.text.trim()) out.set(`note:${row.id}`, row.text);
  for (const row of pe) {
    if (row.relation?.trim() && wanted.has(`person.relation:${row.id}`)) out.set(`person.relation:${row.id}`, row.relation);
    if (row.about?.trim() && wanted.has(`person.about:${row.id}`)) out.set(`person.about:${row.id}`, row.about);
  }
  for (const row of pl) if (row.about?.trim()) out.set(`place.about:${row.id}`, row.about);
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

/** The AI's translation call (lib/ai: translateBatch), passed in so tests can stand in for it. */
export type Translator = (
  items: { key: string; text: string }[],
  lang: Lang,
  personName: string,
) => Promise<{ key: string; sourceLang: string; text: string }[]>;

/**
 * Makes the missing translations of these texts into `lang` and keeps them, in groups so no
 * answer grows too long. Returns every translation kept now, the older ones included.
 */
export async function translateMissing(db: Db, refs: TextRef[], lang: Lang, translate: Translator): Promise<Map<string, string>> {
  const unique = [...new Map(refs.map((ref) => [refKey(ref), ref])).values()];
  const done = await cachedTranslations(db, unique, lang);
  const sources = await sourceTexts(db, unique);
  const missing = unique.filter((ref) => sources.has(refKey(ref)) && !done.has(refKey(ref)));
  if (missing.length === 0) return done;
  const personName = nameFor(await getSettings(db), lang);
  let group: TextRef[] = [];
  let size = 0;
  const flush = async () => {
    if (group.length === 0) return;
    const items = group.map((ref) => ({ key: refKey(ref), text: sources.get(refKey(ref))! }));
    const result = await translate(items, lang, personName);
    const byKey = new Map(group.map((ref) => [refKey(ref), ref]));
    const save = result
      .filter((item) => byKey.has(item.key))
      .map((item) => ({ ref: byKey.get(item.key)!, source: sources.get(item.key)!, text: item.text, sourceLang: item.sourceLang }));
    await saveTranslations(db, save, lang);
    for (const item of save) done.set(refKey(item.ref), item.text);
    group = [];
    size = 0;
  };
  for (const ref of missing) {
    const length = sources.get(refKey(ref))!.length;
    if (group.length >= 40 || size + length > 12_000) await flush();
    group.push(ref);
    size += length;
  }
  await flush();
  return done;
}

/** The refs of a memory's words (title, text, and what is said in it, written down). */
export function memoryRefs(id: string): TextRef[] {
  return [
    { kind: "memory.title", id },
    { kind: "memory.text", id },
    { kind: "memory.transcript", id },
  ];
}

/** The refs of what is written about a person (relation, about) or a place (about). */
export function personRefs(id: string): TextRef[] {
  return [
    { kind: "person.relation", id },
    { kind: "person.about", id },
  ];
}

export function placeRefs(id: string): TextRef[] {
  return [{ kind: "place.about", id }];
}
