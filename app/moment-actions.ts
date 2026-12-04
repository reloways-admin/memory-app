"use server";

import { and, desc, eq, inArray, isNull, like, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { mayTouch, requireArchive } from "@/lib/calm-access";
import { isPublicDemo } from "@/lib/demo";
import { freshIds } from "@/lib/media-access";
import { getDb } from "@/lib/db/client";
import { memories, momentInbox, translations } from "@/lib/db/schema";
import { AiError, aiEnabled, chatReadingCost, fakeAi, findChatMoments, type ChatReading } from "@/lib/ai";
import { AUDIO_PATH, cleanPeaks } from "@/lib/audio";
import { deleteMedia, isSafeMediaPath } from "@/lib/storage";
import { getSettings } from "@/lib/memories";
import { isLang } from "@/lib/i18n/messages";
import { newId } from "@/lib/ids";
import { parseDate } from "@/lib/dates";
import { threadFiles, type ThreadItem } from "@/lib/thread";
import { threadRefs, type TextRef } from "@/lib/translate";
import { translateLater } from "@/lib/translate-run";
import { alertLater } from "@/lib/alerts";

/**
 * Moments from a chat (components/import/ChatImport.tsx): the AI reads the conversation between
 * the remembered person and whoever brought it, part by part, and suggests moments; their photos
 * and voice messages are uploaded and the moments wait in the bringer's own "To review"
 * (components/import/MomentReview.tsx) until they publish them as memories of kind "chat".
 * The chat's words go to the AI only for this, and only what is published is kept for the family.
 */

const ID = /^[a-z0-9]{8,20}$/;

/** Whether the AI can read chats here, and about what reading this much costs. */
export async function chatReadingInfo(chars: unknown, calls: unknown): Promise<{ on: boolean; usd: number | null }> {
  await requireArchive();
  const parsed = z.object({ chars: z.number().int().nonnegative().max(500_000_000), calls: z.number().int().nonnegative().max(100_000) }).safeParse({ chars, calls });
  if (!parsed.success) return { on: false, usd: null };
  const on = aiEnabled() || fakeAi();
  if (!on || fakeAi()) return { on, usd: null };
  return { on, usd: await chatReadingCost(await getDb(), parsed.data.chars, parsed.data.calls) };
}

const line = z.object({
  i: z.number().int().nonnegative(),
  at: z.string().max(25).nullable(),
  from: z.string().max(80),
  text: z.string().max(4000),
  media: z.enum(["photo", "voice", "video", "other"]).nullable(),
});

/** The AI reads one part of the chat and returns the moments it suggests in it. */
export async function readChatPart(
  lines: unknown,
  who: unknown,
  lang: unknown,
): Promise<({ ok: true } & ChatReading) | { ok: false; error: string }> {
  const viewer = await requireArchive();
  const parsedLines = z.array(line).min(1).max(5000).safeParse(lines);
  const parsedWho = z.object({ personChat: z.string().max(80), meChat: z.string().max(80) }).safeParse(who);
  if (!parsedLines.success || !parsedWho.success) return { ok: false, error: "invalid" };
  const db = await getDb();
  const settings = await getSettings(db);
  if (!settings) return { ok: false, error: "invalid" };
  try {
    const reading = await findChatMoments(
      db,
      parsedLines.data,
      parsedWho.data,
      { name: settings.name, born: settings.born, died: settings.died, people: [], places: [] },
      typeof lang === "string" && isLang(lang) ? lang : "en",
      viewer.id,
    );
    return { ok: true, ...reading };
  } catch (error) {
    return { ok: false, error: error instanceof AiError ? error.message : "The AI could not read this part." };
  }
}

/**
 * How far this chat has been read for moments: the time of the last message in any of its moments,
 * waiting in this member's "To review" or already on the timeline. A later reading can go on from
 * there (lib/chat-reading.ts). Null when none of its moments is here yet.
 */
export async function chatReadUntil(chatApp: unknown, chatName: unknown): Promise<string | null> {
  const viewer = await requireArchive();
  const parsed = z.object({ chatApp: z.enum(["whatsapp", "telegram"]), chatName: z.string().trim().max(80).nullable() }).safeParse({ chatApp, chatName });
  if (!parsed.success) return null;
  const { chatApp: app, chatName: name } = parsed.data;
  const db = await getDb();
  // The thread is in the order of the chat: its last message ends the moment.
  const lastAt = (thread: typeof momentInbox.thread | typeof memories.thread) => sql<string | null>`max(${thread} -> -1 ->> 'at')`;
  const [waiting] = await db
    .select({ at: lastAt(momentInbox.thread) })
    .from(momentInbox)
    .where(and(eq(momentInbox.ownerId, viewer.id), eq(momentInbox.chatApp, app), name ? eq(momentInbox.chatName, name) : isNull(momentInbox.chatName)));
  const [kept] = await db
    .select({ at: lastAt(memories.thread) })
    .from(memories)
    .where(and(eq(memories.kind, "chat"), eq(memories.chatApp, app), name ? eq(memories.chatName, name) : isNull(memories.chatName)));
  const times = [waiting?.at, kept?.at].filter((at): at is string => typeof at === "string" && /^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/.test(at));
  return times.length ? times.sort().at(-1)! : null;
}

/** An id for a moment about to be saved (its files go to m/<id>/…). */
export async function prepareMoments(n: unknown): Promise<string[]> {
  await requireArchive();
  if (isPublicDemo()) return []; // The public demo takes no uploads (lib/demo.ts).
  const count = Math.max(0, Math.min(200, Math.floor(Number(n) || 0)));
  return Array.from({ length: count }, () => newId());
}

const threadItem = z.object({
  at: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/).nullable(),
  from: z.string().max(80),
  own: z.boolean(),
  text: z.string().max(4000).optional(),
  photo: z.object({ full: z.string().max(80), thumb: z.string().max(80), width: z.number().int().positive().max(20000), height: z.number().int().positive().max(20000), memoryId: z.string().regex(ID).optional() }).optional(),
  audio: z.object({ path: z.string().max(80), duration: z.number().nonnegative().max(86400).nullable(), peaks: z.unknown().optional() }).optional(),
});

const incoming = z.object({
  id: z.string().regex(ID),
  chatApp: z.enum(["whatsapp", "telegram"]),
  chatName: z.string().trim().max(80).nullable(),
  title: z.string().trim().max(200),
  why: z.string().trim().max(300).nullable(),
  care: z.boolean(),
  thread: z.array(threadItem).min(1).max(200),
});

/** Only files of this moment's own folder, of the right kinds (a photo already here is checked against its memory). */
function ownFiles(id: string, thread: z.infer<typeof threadItem>[]): boolean {
  return thread.every(
    (item) =>
      (!item.photo || item.photo.memoryId || [item.photo.full, item.photo.thumb].every((path) => isSafeMediaPath(path) && path.startsWith(`m/${id}/`) && /\.jpg$/.test(path))) &&
      (!item.audio || (isSafeMediaPath(item.audio.path) && item.audio.path.startsWith(`m/${id}/`) && AUDIO_PATH.test(item.audio.path))),
  );
}

/** A moment whose files are already uploaded joins the bringer's "To review". */
export async function addMomentToInbox(input: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  if (isPublicDemo()) return { ok: false }; // The public demo takes no uploads (lib/demo.ts).
  const parsed = incoming.safeParse(input);
  if (!parsed.success || !ownFiles(parsed.data.id, parsed.data.thread)) return { ok: false };
  const { thread, ...rest } = parsed.data;
  const db = await getDb();
  // Its own folder (prepareMoments): never another memory's files.
  if (!(await freshIds(db, [rest.id]))) return { ok: false };
  // A photo already here keeps pointing at that memory's own files, and only at them, and only at one they may see.
  for (const item of thread) {
    if (!item.photo?.memoryId) continue;
    const memory = (await db.select({ full: memories.fullPath, thumb: memories.thumbPath }).from(memories).where(eq(memories.id, item.photo.memoryId)).limit(1))[0];
    if (!memory || memory.full !== item.photo.full || memory.thumb !== item.photo.thumb) return { ok: false };
    if (!(await mayTouch(db, viewer, item.photo.memoryId))) return { ok: false };
  }
  const clean: ThreadItem[] = thread.map(({ audio, ...item }) => ({ ...item, ...(audio ? { audio: { path: audio.path, duration: audio.duration, peaks: cleanPeaks(audio.peaks) } } : {}) }));
  const first = clean.find((item) => item.at)?.at ?? null;
  await db.insert(momentInbox).values({ ...rest, thread: clean, sentAt: first ? new Date(`${first}Z`) : null, ownerId: viewer.id });
  revalidatePath("/inbox");
  return { ok: true };
}

export async function myMomentInbox() {
  const viewer = await requireArchive();
  const db = await getDb();
  return db.select().from(momentInbox).where(eq(momentInbox.ownerId, viewer.id)).orderBy(desc(momentInbox.sentAt), desc(momentInbox.createdAt)).limit(1000);
}

export async function titleMoment(id: unknown, title: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  const parsed = z.object({ id: z.string().regex(ID), title: z.string().max(200) }).safeParse({ id, title });
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  await db.update(momentInbox).set({ title: parsed.data.title.trim() }).where(and(eq(momentInbox.ownerId, viewer.id), eq(momentInbox.id, parsed.data.id)));
  return { ok: true };
}

/** Takes one message out of a waiting moment (its photo or voice message is deleted too). */
export async function trimMoment(id: unknown, index: unknown): Promise<{ ok: boolean; thread?: ThreadItem[] }> {
  const viewer = await requireArchive();
  const parsed = z.object({ id: z.string().regex(ID), index: z.number().int().nonnegative() }).safeParse({ id, index });
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  const row = (await db.select().from(momentInbox).where(and(eq(momentInbox.ownerId, viewer.id), eq(momentInbox.id, parsed.data.id))).limit(1))[0];
  if (!row || !row.thread[parsed.data.index] || row.thread.length < 2) return { ok: false };
  const removed = row.thread[parsed.data.index];
  const thread = row.thread.filter((_, i) => i !== parsed.data.index);
  await db.update(momentInbox).set({ thread }).where(eq(momentInbox.id, row.id));
  await deleteMedia(threadFiles([removed]));
  return { ok: true, thread };
}

/** Turns waiting moments into memories the family sees, each on the day it happened. */
export async function publishMoments(ids: unknown, titles: unknown = {}): Promise<{ ok: true; count: number } | { ok: false }> {
  const viewer = await requireArchive();
  const parsed = z.array(z.string().regex(ID)).min(1).max(1000).safeParse(ids);
  const named = z.record(z.string().regex(ID), z.string().max(200)).safeParse(titles);
  if (!parsed.success || !named.success) return { ok: false };
  const db = await getDb();
  const rows = await db.select().from(momentInbox).where(and(eq(momentInbox.ownerId, viewer.id), inArray(momentInbox.id, parsed.data)));
  const toTranslate: TextRef[] = [];
  for (const row of rows) {
    const date = parseDate(row.sentAt ? row.sentAt.toISOString().slice(0, 10) : null);
    await db.insert(memories).values({
      id: row.id,
      kind: "chat",
      title: (named.data[row.id] ?? row.title).trim() || null,
      text: "",
      precision: date.precision,
      approx: false,
      year: date.year,
      month: date.month,
      day: date.day,
      takenAt: row.sentAt,
      thread: row.thread,
      chatName: row.chatName,
      chatApp: row.chatApp,
      authorId: viewer.id,
    });
    await db.delete(momentInbox).where(eq(momentInbox.id, row.id));
    // The memory keeps the moment's id: translations made while it waited go with it (checked against
    // their words when read), and the rest are made now, in all three languages.
    await db.update(translations).set({ kind: "memory.message" }).where(and(eq(translations.kind, "moment.message"), like(translations.sourceId, `${row.id}-%`)));
    await db.update(translations).set({ kind: "memory.title" }).where(and(eq(translations.kind, "moment.title"), eq(translations.sourceId, row.id)));
    await db.delete(translations).where(and(eq(translations.kind, "moment.why"), eq(translations.sourceId, row.id)));
    toTranslate.push({ kind: "memory.title", id: row.id }, ...threadRefs(row.id, row.thread));
  }
  translateLater(toTranslate, viewer.id);
  if (rows.length) alertLater();
  return { ok: true, count: rows.length };
}

/** Leaves waiting moments out: their photos and voice messages are deleted too. */
export async function discardMoments(ids: unknown): Promise<{ ok: true; count: number } | { ok: false }> {
  const viewer = await requireArchive();
  const parsed = z.array(z.string().regex(ID)).min(1).max(1000).safeParse(ids);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  const rows = await db.select({ id: momentInbox.id, thread: momentInbox.thread }).from(momentInbox).where(and(eq(momentInbox.ownerId, viewer.id), inArray(momentInbox.id, parsed.data)));
  if (rows.length === 0) return { ok: true, count: 0 };
  await deleteMedia(rows.flatMap((row) => threadFiles(row.thread)));
  await db.delete(momentInbox).where(inArray(momentInbox.id, rows.map((row) => row.id)));
  return { ok: true, count: rows.length };
}
