"use server";

import { and, desc, eq, inArray, isNotNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMember } from "@/lib/auth";
import { reachOf, requireArchive, visibleWhere } from "@/lib/calm-access";
import { isPublicDemo } from "@/lib/demo";
import { freshIds } from "@/lib/media-access";
import { getDb } from "@/lib/db/client";
import { getSettings } from "@/lib/memories";
import { members, memories, voiceInbox } from "@/lib/db/schema";
import { AUDIO_EXTS, audioPathFor, cleanPeaks, type AudioExt } from "@/lib/audio";
import { deleteMedia, isAudioPath } from "@/lib/storage";
import { newId } from "@/lib/ids";
import { parseDate } from "@/lib/dates";
import { memoryRefs } from "@/lib/translate";
import { translateLater } from "@/lib/translate-run";
import { alertLater } from "@/lib/alerts";

/**
 * Voice messages from a WhatsApp or Telegram chat export: chosen in the browser
 * (components/import/ChatImport.tsx), uploaded to their final paths, and kept in the bringer's
 * own list until they publish them (components/import/VoiceReview.tsx). Nobody else sees them.
 */

const ID = /^[a-z0-9]{8,20}$/;
const HASH = /^[0-9a-f]{32}$/;

/**
 * Which of these files are already here: published by anyone (with who added them and when), or
 * waiting in my own list. Another member's unpublished list is never looked at.
 */
export async function knownVoiceFiles(hashes: unknown): Promise<{ hash: string; by: string | null; at: string | null; mine: boolean }[]> {
  const viewer = await requireArchive();
  const parsed = z.array(z.string().regex(HASH)).max(5000).safeParse(hashes);
  if (!parsed.success || parsed.data.length === 0) return [];
  const db = await getDb();
  const [kept, waiting] = await Promise.all([
    db
      .select({ hash: memories.fileHash, by: members.name, at: memories.createdAt })
      .from(memories)
      .leftJoin(members, eq(members.id, memories.authorId))
      // Only recordings they may see: one hidden from the family is not even said to be here.
      .where(and(isNotNull(memories.fileHash), inArray(memories.fileHash, parsed.data), visibleWhere(await reachOf(db, await getSettings(db), viewer)))),
    db
      .select({ hash: voiceInbox.fileHash })
      .from(voiceInbox)
      .where(and(eq(voiceInbox.ownerId, viewer.id), inArray(voiceInbox.fileHash, parsed.data))),
  ]);
  return [
    ...kept.map((row) => ({ hash: row.hash!, by: row.by, at: row.at.toISOString(), mine: false })),
    ...waiting.map((row) => ({ hash: row.hash!, by: null, at: null, mine: true })),
  ];
}

/** Ids and paths for voice messages about to be uploaded, one per file type given. */
export async function prepareVoices(exts: unknown): Promise<{ id: string; path: string }[] | null> {
  await requireArchive();
  if (isPublicDemo()) return null; // The public demo takes no uploads (lib/demo.ts).
  const parsed = z.array(z.string()).min(1).max(50).safeParse(exts);
  if (!parsed.success || parsed.data.some((ext) => !AUDIO_EXTS.includes(ext as AudioExt))) return null;
  return parsed.data.map((ext) => {
    const id = newId();
    return { id, path: audioPathFor(id, ext as AudioExt) };
  });
}

const incoming = z.object({
  id: z.string().regex(ID),
  audioPath: z.string().max(80),
  chatApp: z.enum(["whatsapp", "telegram"]),
  chatName: z.string().trim().max(80).nullable(),
  fileName: z.string().max(300).nullable(),
  bytes: z.number().int().nonnegative().max(400_000_000),
  duration: z.number().nonnegative().max(24 * 3600).nullable(),
  peaks: z.unknown().optional(),
  fileHash: z.string().regex(HASH).nullable(),
  sentAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/).nullable(),
  speaker: z.string().trim().max(80).nullable(),
  ownVoice: z.boolean(),
});

/** Voice messages already uploaded to their final paths join the bringer's "To review" list. */
export async function addVoicesToInbox(items: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  if (isPublicDemo()) return { ok: false }; // The public demo takes no uploads (lib/demo.ts).
  const parsed = z.array(incoming).min(1).max(50).safeParse(items);
  if (!parsed.success) return { ok: false };
  if (parsed.data.some((item) => !isAudioPath(item.audioPath, item.id))) return { ok: false };
  const db = await getDb();
  // Each in a folder of its own (prepareVoices): never another memory's files.
  if (!(await freshIds(db, parsed.data.map((item) => item.id)))) return { ok: false };
  await db.insert(voiceInbox).values(
    parsed.data.map((item) => ({
      ...item,
      peaks: cleanPeaks(item.peaks),
      sentAt: item.sentAt ? new Date(`${item.sentAt}Z`) : null,
      ownerId: viewer.id,
    })),
  );
  revalidatePath("/inbox");
  return { ok: true };
}

export async function myVoiceInbox() {
  const viewer = await requireArchive();
  const db = await getDb();
  return db.select().from(voiceInbox).where(eq(voiceInbox.ownerId, viewer.id)).orderBy(desc(voiceInbox.sentAt), desc(voiceInbox.createdAt)).limit(2000);
}

/** Writes down what is said in waiting voice messages, one at a time (OpenAI, lib/ai/transcribe.ts). */
export async function transcribeVoice(id: unknown): Promise<{ ok: true; text: string } | { ok: false; error: string }> {
  const viewer = await requireMember();
  const parsed = z.string().regex(ID).safeParse(id);
  if (!parsed.success) return { ok: false, error: "Not found." };
  const db = await getDb();
  const row = (await db.select().from(voiceInbox).where(and(eq(voiceInbox.ownerId, viewer.id), eq(voiceInbox.id, parsed.data))).limit(1))[0];
  if (!row) return { ok: false, error: "Not found." };
  try {
    const { transcribe } = await import("@/lib/ai/transcribe");
    const text = await transcribe(db, row.audioPath, viewer.id);
    await db.update(voiceInbox).set({ transcript: text }).where(eq(voiceInbox.id, row.id));
    return { ok: true, text };
  } catch (error) {
    const { AiError } = await import("@/lib/ai/provider");
    return { ok: false, error: error instanceof AiError ? error.message : "The recording could not be written down." };
  }
}

/** A title for a waiting voice message, kept at once. */
export async function titleVoice(id: unknown, title: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  const parsed = z.object({ id: z.string().regex(ID), title: z.string().max(200) }).safeParse({ id, title });
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  await db.update(voiceInbox).set({ words: parsed.data.title.trim() }).where(and(eq(voiceInbox.ownerId, viewer.id), eq(voiceInbox.id, parsed.data.id)));
  return { ok: true };
}

/** Whose voice a waiting message is: changed by hand when the chat's name was the wrong guess. */
export async function ownVoiceInbox(ids: unknown, own: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  const parsed = z.object({ ids: z.array(z.string().regex(ID)).min(1).max(2000), own: z.boolean() }).safeParse({ ids, own });
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  await db.update(voiceInbox).set({ ownVoice: parsed.data.own }).where(and(eq(voiceInbox.ownerId, viewer.id), inArray(voiceInbox.id, parsed.data.ids)));
  return { ok: true };
}

/**
 * Turns waiting voice messages into recordings the family sees: each on the day it was sent, with
 * who sent it and the chat it came from, added by the person who brought it.
 */
export async function publishVoices(ids: unknown, titles: unknown = {}): Promise<{ ok: true; count: number } | { ok: false }> {
  const viewer = await requireArchive();
  const parsed = z.array(z.string().regex(ID)).min(1).max(2000).safeParse(ids);
  // The titles as they stand on the screen (one may be typed and not yet kept).
  const named = z.record(z.string().regex(ID), z.string().max(200)).safeParse(titles);
  if (!parsed.success || !named.success) return { ok: false };
  const db = await getDb();
  const rows = await db.select().from(voiceInbox).where(and(eq(voiceInbox.ownerId, viewer.id), inArray(voiceInbox.id, parsed.data)));
  for (const row of rows) {
    row.words = (named.data[row.id] ?? row.words).trim();
    const date = parseDate(row.sentAt ? row.sentAt.toISOString().slice(0, 10) : null);
    await db.insert(memories).values({
      id: row.id,
      kind: "audio",
      title: row.words || null,
      text: "",
      precision: date.precision,
      approx: false,
      year: date.year,
      month: date.month,
      day: date.day,
      takenAt: row.sentAt,
      audioPath: row.audioPath,
      duration: row.duration,
      bytes: row.bytes,
      peaks: row.peaks,
      ownVoice: row.ownVoice,
      speaker: row.speaker,
      chatName: row.chatName,
      chatApp: row.chatApp,
      fileHash: row.fileHash,
      transcript: row.transcript,
      authorId: viewer.id,
    });
    await db.delete(voiceInbox).where(eq(voiceInbox.id, row.id));
  }
  translateLater(rows.filter((row) => row.words.trim() || row.transcript?.trim()).flatMap((row) => memoryRefs(row.id)), viewer.id);
  if (rows.length) alertLater();
  return { ok: true, count: rows.length };
}

/** Leaves waiting voice messages out: their files are deleted too. */
export async function discardVoices(ids: unknown): Promise<{ ok: true; count: number } | { ok: false }> {
  const viewer = await requireArchive();
  const parsed = z.array(z.string().regex(ID)).min(1).max(2000).safeParse(ids);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  const rows = await db
    .select({ id: voiceInbox.id, audioPath: voiceInbox.audioPath })
    .from(voiceInbox)
    .where(and(eq(voiceInbox.ownerId, viewer.id), inArray(voiceInbox.id, parsed.data)));
  if (rows.length === 0) return { ok: true, count: 0 };
  await deleteMedia(rows.map((row) => row.audioPath));
  await db.delete(voiceInbox).where(inArray(voiceInbox.id, rows.map((row) => row.id)));
  return { ok: true, count: rows.length };
}
