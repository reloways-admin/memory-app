import { createHash } from "node:crypto";
import { mainBlock, readerBlock } from "./bilingual";
import { and, eq, inArray, sql } from "drizzle-orm";
import type { ThreadItem } from "@/lib/thread";
import type { Db } from "@/lib/db/client";
import { comments, eventInbox, inbox, linkInbox, memories, momentInbox, noteComments, notes, people, places, translations, voiceInbox } from "@/lib/db/schema";
import type { Lang } from "@/lib/dates";
import { guessLang } from "@/lib/lang-guess";
import { seesMemory, type Reach } from "@/lib/calm";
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
/** memory.message: one message of a chat moment, "<memory id>-<its place in the thread>". */
/** memory.tags: a memory's keywords, as one list ("garden, summer, dinner"; tagsText, tagsFrom). */
/** note.comment: a reply under a note on the wall (lib/note-replies.ts). */
export type TextKind = "memory.title" | "memory.text" | "memory.transcript" | "memory.message" | "memory.tags" | "comment" | "note" | "note.comment" | "person.relation" | "person.about" | "place.about" | WaitingKind;
export type TextRef = { kind: TextKind; id: string };

/**
 * Words still waiting under "To review", seen only by whoever brought them: what a chat said and
 * what the AI wrote about it. Translated on request (app/inbox, components/import/ReviewTranslation.tsx),
 * like everything else into all three languages. A chat message is "<moment id>-<its place in the thread>".
 */
export const WAITING_KINDS = [
  "link.words",
  "link.why",
  "moment.title",
  "moment.why",
  "moment.message",
  "event.name",
  "event.why",
  "inbox.words",
  "inbox.care",
  "voice.transcript",
] as const;
export type WaitingKind = (typeof WAITING_KINDS)[number];
export const TEXT_KINDS = ["memory.title", "memory.text", "memory.transcript", "memory.message", "memory.tags", "comment", "note", "note.comment", "person.relation", "person.about", "place.about", ...WAITING_KINDS] as const;

export function isWaitingKind(kind: TextKind): kind is WaitingKind {
  return (WAITING_KINDS as readonly string[]).includes(kind);
}

/** The item a ref belongs to: the moment or memory for one of its messages. */
function waitingId(ref: TextRef): string {
  return ref.kind === "moment.message" || ref.kind === "memory.message" ? ref.id.replace(/-\d+$/, "") : ref.id;
}

/** The refs of a chat moment's messages that have words. */
export function threadRefs(memoryId: string, thread: { text?: string }[] | null | undefined, limit = Infinity): TextRef[] {
  return (thread ?? []).slice(0, limit).flatMap((message, index) => (message.text?.trim() ? [{ kind: "memory.message" as const, id: `${memoryId}-${index}` }] : []));
}

/**
 * Of these refs, those this member may read: only their own waiting words, and, given who is looking
 * (`reach`), only the words of what they may see (lib/calm.ts: seesMemory): a memory's and its
 * comments' (someone who sees only the selection: not others' personal comments), and people's and
 * places' only for whoever may see more than the selection. Translating a text is reading it.
 */
export async function readableRefs(db: Db, refs: TextRef[], memberId: string, reach?: Reach): Promise<TextRef[]> {
  if (reach && !reach.admin) refs = await seenRefs(db, refs, reach);
  const waiting = refs.filter((ref) => isWaitingKind(ref.kind));
  if (waiting.length === 0) return refs;
  const ids = (prefix: string) => [...new Set(waiting.filter((ref) => ref.kind.startsWith(prefix)).map(waitingId))];
  const mine = async (table: typeof linkInbox | typeof momentInbox | typeof eventInbox | typeof inbox | typeof voiceInbox, list: string[]) =>
    list.length ? (await db.select({ id: table.id }).from(table).where(and(inArray(table.id, list), eq(table.ownerId, memberId)))).map((row) => row.id) : [];
  const owned = new Set([
    ...(await mine(linkInbox, ids("link."))),
    ...(await mine(momentInbox, ids("moment."))),
    ...(await mine(eventInbox, ids("event."))),
    ...(await mine(inbox, ids("inbox."))),
    ...(await mine(voiceInbox, ids("voice."))),
  ]);
  return refs.filter((ref) => !isWaitingKind(ref.kind) || owned.has(waitingId(ref)));
}

/** The refs of what this viewer may see (readableRefs); waiting words are checked there. */
async function seenRefs(db: Db, refs: TextRef[], reach: Reach): Promise<TextRef[]> {
  const memoryIds = [...new Set(refs.filter((ref) => ref.kind.startsWith("memory.")).map(waitingId))];
  const commentIds = refs.filter((ref) => ref.kind === "comment").map((ref) => ref.id);
  const noteIds = reach.closed ? refs.filter((ref) => ref.kind === "note").map((ref) => ref.id) : [];
  const replyIds = reach.closed ? refs.filter((ref) => ref.kind === "note.comment").map((ref) => ref.id) : [];
  const [cards, said, wall, replies] = await Promise.all([
    memoryIds.length
      ? db.select({ id: memories.id, kind: memories.kind, authorId: memories.authorId, hiddenAt: memories.hiddenAt, onlyFor: memories.onlyFor, calm: memories.calm }).from(memories).where(inArray(memories.id, memoryIds))
      : Promise.resolve([]),
    commentIds.length
      ? db
          .select({ id: comments.id, personal: comments.personal, memberId: comments.memberId, kind: memories.kind, authorId: memories.authorId, hiddenAt: memories.hiddenAt, onlyFor: memories.onlyFor, calm: memories.calm })
          .from(comments)
          .innerJoin(memories, eq(memories.id, comments.memoryId))
          .where(inArray(comments.id, commentIds))
      : Promise.resolve([]),
    noteIds.length ? db.select({ id: notes.id, personal: notes.personal, memberId: notes.memberId }).from(notes).where(inArray(notes.id, noteIds)) : Promise.resolve([]),
    // A reply under a note is read by whoever reads the note.
    replyIds.length
      ? db
          .select({ id: noteComments.id, personal: notes.personal, memberId: notes.memberId })
          .from(noteComments)
          .innerJoin(notes, eq(notes.id, noteComments.noteId))
          .where(inArray(noteComments.id, replyIds))
      : Promise.resolve([]),
  ]);
  const seen = new Set(cards.filter((card) => seesMemory(reach, card)).map((card) => card.id));
  // Someone who sees only the selection: not others' personal comments and wall notes.
  const open = (row: { personal: boolean; memberId: string | null }) => !reach.closed || !row.personal || row.memberId === reach.id;
  const heard = new Set(said.filter((row) => seesMemory(reach, row) && open(row)).map((row) => row.id));
  const pinned = new Set(wall.filter(open).map((row) => row.id));
  const answered = new Set(replies.filter(open).map((row) => row.id));
  return refs.filter((ref) => {
    if (ref.kind.startsWith("memory.")) return seen.has(waitingId(ref));
    if (ref.kind === "comment") return heard.has(ref.id);
    if (ref.kind === "note") return !reach.closed || pinned.has(ref.id);
    if (ref.kind === "note.comment") return !reach.closed || answered.has(ref.id);
    if (ref.kind.startsWith("person.") || ref.kind === "place.about") return !reach.closed;
    return true;
  });
}

export function refKey(ref: TextRef): string {
  return `${ref.kind}:${ref.id}`;
}

export function hashText(text: string): string {
  return createHash("sha1").update(text).digest("hex");
}

/** The current texts behind the refs (empty ones left out). */
export async function sourceTexts(db: Db, refs: TextRef[]): Promise<Map<string, string>> {
  const out = new Map<string, string>();
  const memoryIds = [...new Set(refs.filter((r) => r.kind.startsWith("memory.")).map(waitingId))];
  const commentIds = refs.filter((r) => r.kind === "comment").map((r) => r.id);
  const noteIds = refs.filter((r) => r.kind === "note").map((r) => r.id);
  const replyIds = refs.filter((r) => r.kind === "note.comment").map((r) => r.id);
  const personIds = [...new Set(refs.filter((r) => r.kind.startsWith("person.")).map((r) => r.id))];
  const placeIds = refs.filter((r) => r.kind === "place.about").map((r) => r.id);
  const waitingIds = (prefix: string) => [...new Set(refs.filter((r) => r.kind.startsWith(prefix)).map(waitingId))];
  const [linkIds, momentIds, eventIds, inboxIds, voiceIds] = [waitingIds("link."), waitingIds("moment."), waitingIds("event."), waitingIds("inbox."), waitingIds("voice.")];
  const [li, mo, ev, ib, vo] = await Promise.all([
    linkIds.length ? db.select({ id: linkInbox.id, words: linkInbox.words, why: linkInbox.why }).from(linkInbox).where(inArray(linkInbox.id, linkIds)) : Promise.resolve([]),
    momentIds.length
      ? db.select({ id: momentInbox.id, title: momentInbox.title, why: momentInbox.why, thread: momentInbox.thread }).from(momentInbox).where(inArray(momentInbox.id, momentIds))
      : Promise.resolve([]),
    eventIds.length ? db.select({ id: eventInbox.id, name: eventInbox.name, why: eventInbox.why }).from(eventInbox).where(inArray(eventInbox.id, eventIds)) : Promise.resolve([]),
    inboxIds.length ? db.select({ id: inbox.id, words: inbox.words, care: inbox.careReason }).from(inbox).where(inArray(inbox.id, inboxIds)) : Promise.resolve([]),
    voiceIds.length ? db.select({ id: voiceInbox.id, transcript: voiceInbox.transcript }).from(voiceInbox).where(inArray(voiceInbox.id, voiceIds)) : Promise.resolve([]),
  ]);
  const [m, c, n, r, pe, pl] = await Promise.all([
    memoryIds.length
      ? db
          // Only what is asked for: a chat's whole thread or a recording's transcript is read only when one
          // of their words is (the timeline asks for thousands of titles and words at once).
          .select({
            id: memories.id,
            title: memories.title,
            text: memories.text,
            transcript: refs.some((r) => r.kind === "memory.transcript") ? memories.transcript : sql<string | null>`null`,
            thread: refs.some((r) => r.kind === "memory.message") ? memories.thread : sql<ThreadItem[] | null>`null`,
            tags: refs.some((r) => r.kind === "memory.tags") ? memories.tags : sql<string[] | null>`null`,
          })
          .from(memories)
          .where(inArray(memories.id, memoryIds))
      : Promise.resolve([]),
    commentIds.length
      ? db.select({ id: comments.id, text: comments.text }).from(comments).where(inArray(comments.id, commentIds))
      : Promise.resolve([]),
    noteIds.length ? db.select({ id: notes.id, text: notes.text }).from(notes).where(inArray(notes.id, noteIds)) : Promise.resolve([]),
    replyIds.length ? db.select({ id: noteComments.id, text: noteComments.text }).from(noteComments).where(inArray(noteComments.id, replyIds)) : Promise.resolve([]),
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
    const tags = tagsText(row.tags ?? []);
    if (tags && wanted.has(`memory.tags:${row.id}`)) out.set(`memory.tags:${row.id}`, tags);
    (row.thread ?? []).forEach((message, index) => {
      const key = `memory.message:${row.id}-${index}`;
      if (message.text?.trim() && wanted.has(key)) out.set(key, message.text);
    });
  }
  for (const row of c) if (row.text.trim()) out.set(`comment:${row.id}`, row.text);
  for (const row of n) if (row.text.trim()) out.set(`note:${row.id}`, row.text);
  for (const row of r) if (row.text.trim()) out.set(`note.comment:${row.id}`, row.text);
  for (const row of pe) {
    if (row.relation?.trim() && wanted.has(`person.relation:${row.id}`)) out.set(`person.relation:${row.id}`, row.relation);
    if (row.about?.trim() && wanted.has(`person.about:${row.id}`)) out.set(`person.about:${row.id}`, row.about);
  }
  for (const row of pl) if (row.about?.trim()) out.set(`place.about:${row.id}`, row.about);
  const put = (key: string, text: string | null | undefined) => {
    if (text?.trim() && wanted.has(key)) out.set(key, text);
  };
  for (const row of li) {
    put(`link.words:${row.id}`, row.words);
    put(`link.why:${row.id}`, row.why);
  }
  for (const row of mo) {
    put(`moment.title:${row.id}`, row.title);
    put(`moment.why:${row.id}`, row.why);
    row.thread.forEach((message, index) => put(`moment.message:${row.id}-${index}`, message.text));
  }
  for (const row of ev) {
    put(`event.name:${row.id}`, row.name);
    put(`event.why:${row.id}`, row.why);
  }
  for (const row of ib) {
    put(`inbox.words:${row.id}`, row.words);
    put(`inbox.care:${row.id}`, row.care);
  }
  for (const row of vo) put(`voice.transcript:${row.id}`, row.transcript);
  // A text its writer wrote in two languages is translated from its first part only (lib/bilingual.ts):
  // whoever reads one of its languages sees that part as written, anyone else one translation.
  for (const [key, text] of out) out.set(key, mainBlock(text));
  return out;
}

/**
 * Translations already kept for these texts in `lang`, still matching the text. A text that is
 * already in `lang` maps to itself. No call to Claude.
 */
export async function cachedTranslations(db: Db, refs: TextRef[], lang: Lang, known?: Map<string, string>): Promise<Map<string, string>> {
  return (await keptWithSources(db, refs, lang, known)).kept;
}

/** How many items one read of the kept translations asks about (a page can ask about thousands). */
const READ_GROUP = 1000;

/**
 * The kept translations of these texts into `lang` (cachedTranslations), and the texts they were made
 * from. `known`: texts the caller already holds (a page's cards, by refKey), not read again. One plain
 * read per thousand items (this language, these ids) instead of one condition per text: the timeline
 * asks about thousands at once, and a query with thousands of conditions took seconds.
 */
async function keptWithSources(db: Db, refs: TextRef[], lang: Lang, known?: Map<string, string>): Promise<{ kept: Map<string, string>; sources: Map<string, string> }> {
  const kept = new Map<string, string>();
  const sources = new Map<string, string>();
  if (refs.length === 0) return { kept, sources };
  const unknown: TextRef[] = [];
  for (const ref of refs) {
    const text = known?.get(refKey(ref));
    if (text === undefined) unknown.push(ref);
    else if (text.trim()) sources.set(refKey(ref), text);
  }
  const ids = [...new Set(refs.map((ref) => ref.id))];
  const groups: string[][] = [];
  for (let at = 0; at < ids.length; at += READ_GROUP) groups.push(ids.slice(at, at + READ_GROUP));
  const [read, ...parts] = await Promise.all([
    unknown.length ? sourceTexts(db, unknown) : Promise.resolve(new Map<string, string>()),
    ...groups.map((group) =>
      db
        .select({ kind: translations.kind, sourceId: translations.sourceId, sourceHash: translations.sourceHash, text: translations.text })
        .from(translations)
        .where(and(eq(translations.lang, lang), inArray(translations.sourceId, group))),
    ),
  ]);
  for (const [key, text] of read) sources.set(key, text);
  for (const row of parts.flat()) {
    const key = `${row.kind}:${row.sourceId}`;
    const source = sources.get(key);
    if (source !== undefined && row.sourceHash === hashText(source)) kept.set(key, row.text);
  }
  for (const [key, source] of sources) {
    if (!kept.has(key) && guessLang(source) === lang) kept.set(key, source);
  }
  return { kept, sources };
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
/** The words of these cards as they are, by refKey: so looking up their translations doesn't read them again. */
export function cardSources(cards: { id: string; title: string | null; text: string }[]): Map<string, string> {
  const out = new Map<string, string>();
  for (const card of cards) {
    if (card.title?.trim()) out.set(`memory.title:${card.id}`, card.title);
    if (card.text.trim()) out.set(`memory.text:${card.id}`, card.text);
  }
  return out;
}

/** The words of chat moments' first messages as they are, by refKey (threadRefs). */
export function threadSources(cards: { id: string; thread: { text?: string }[] | null }[], limit = Infinity): Map<string, string> {
  const out = new Map<string, string>();
  for (const card of cards) {
    (card.thread ?? []).slice(0, limit).forEach((message, index) => {
      if (message.text?.trim()) out.set(`memory.message:${card.id}-${index}`, message.text);
    });
  }
  return out;
}

export function cardRefs(cards: { id: string; title: string | null; text: string }[]): TextRef[] {
  const refs: TextRef[] = [];
  for (const card of cards) {
    if (card.title?.trim()) refs.push({ kind: "memory.title", id: card.id });
    if (card.text.trim()) refs.push({ kind: "memory.text", id: card.id });
  }
  return refs;
}

/** Cards with their texts swapped for kept translations, where there are any. */
export function applyToCards<T extends { id: string; title: string | null; text: string }>(cards: T[], map: Map<string, string>, lang?: Lang): T[] {
  // A text written in two languages shows the reader's own part as written, when it has one (lib/bilingual.ts).
  const own = (text: string | null) => (lang && text ? readerBlock(text, lang) : null);
  return cards.map((card) => ({
    ...card,
    title: own(card.title) ?? map.get(`memory.title:${card.id}`) ?? card.title,
    text: own(card.text) ?? map.get(`memory.text:${card.id}`) ?? card.text,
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
  const { kept: done, sources } = await keptWithSources(db, unique, lang);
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

/** The refs of a memory's words (title, text, what is said in it, written down, and its keywords). */
export function memoryRefs(id: string): TextRef[] {
  return [
    { kind: "memory.title", id },
    { kind: "memory.text", id },
    { kind: "memory.transcript", id },
    { kind: "memory.tags", id },
  ];
}

/**
 * A memory's keywords are written in the language of whoever brought it (the AI's suggestions, or
 * typed by hand). They are translated as one list, joined by commas, and split again to show.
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
