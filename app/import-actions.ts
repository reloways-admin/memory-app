"use server";

import { and, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { sortedDate } from "@/lib/import/sorted-date";
import { requireMember } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { inbox, memories, memoryPeople, people, places } from "@/lib/db/schema";
import { parseDate, type Lang } from "@/lib/dates";
import { isLang } from "@/lib/i18n/messages";
import { getSettings } from "@/lib/memories";
import { deleteMedia, isClipPath, isSafeMediaPath, isVideoPath, readMedia, VIDEO_MAX_BYTES } from "@/lib/storage";
import { AiError, aiEnabled, sortImportedPhotos } from "@/lib/ai";
import { memoryRefs } from "@/lib/translate";
import { translateLater } from "@/lib/translate-run";

/**
 * Bringing in many photos at once (a selection, a folder, a Telegram export, a shared Google
 * album): they wait in the bringer's own "To review" list, the AI sorts them a few at a time and
 * points out photos the family may want to look at first, and only what the person publishes
 * becomes memories the family sees. Anything not published stays there, only for them, so they
 * can stop and go on later; they can also keep a photo aside on purpose.
 */

const HASH = /^[0-9a-f]{16}$/;
const ID = /^[a-z0-9]{8,20}$/;

/** The fingerprints of every photo already here or waiting, so the browser can skip copies. */
export async function knownFingerprints(): Promise<string[]> {
  await requireMember();
  const db = await getDb();
  const [kept, waiting] = await Promise.all([
    db.select({ phash: memories.phash }).from(memories).where(isNotNull(memories.phash)),
    db.select({ phash: inbox.phash }).from(inbox).where(isNotNull(inbox.phash)),
  ]);
  return [...kept, ...waiting].map((row) => row.phash!).filter((hash) => HASH.test(hash));
}

const incoming = z.object({
  id: z.string().regex(ID),
  source: z.enum(["files", "folder", "telegram"]),
  fileName: z.string().max(300).nullable(),
  fullPath: z.string().max(200),
  thumbPath: z.string().max(200),
  /** A Live Photo's clip, brought in with its photo (m/<id>/live.mov). */
  clipPath: z.string().max(200).nullable().optional(),
  /** A video of its own (m/<id>/video.mov): its frame is the photo above. */
  kind: z.enum(["photo", "video"]).optional(),
  videoPath: z.string().max(200).nullable().optional(),
  duration: z.number().min(0).max(100_000).nullable().optional(),
  width: z.number().int().positive().max(20000),
  height: z.number().int().positive().max(20000),
  bytes: z.number().int().nonnegative().max(VIDEO_MAX_BYTES + 100_000_000),
  takenAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/).nullable(),
  date: z.string().max(12).nullable(),
  dateSource: z.enum(["camera", "name", "chat"]).nullable(),
  lat: z.number().min(-90).max(90).nullable(),
  lng: z.number().min(-180).max(180).nullable(),
  phash: z.string().regex(HASH).nullable(),
  chatText: z.string().max(500).nullable(),
  chatFrom: z.string().max(80).nullable(),
  flag: z.enum(["screenshot"]).nullable(),
});

/** Photos already uploaded to their final paths join the bringer's "To review" list. */
export async function addToInbox(items: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireMember();
  const parsed = z.array(incoming).min(1).max(20).safeParse(items);
  if (!parsed.success) return { ok: false };
  for (const item of parsed.data) {
    if (!isSafeMediaPath(item.fullPath) || !isSafeMediaPath(item.thumbPath)) return { ok: false };
    if (!item.fullPath.startsWith(`m/${item.id}/`) || !item.thumbPath.startsWith(`m/${item.id}/`)) return { ok: false };
    if (item.clipPath && !isClipPath(item.clipPath, item.id)) return { ok: false };
    if ((item.kind === "video") !== !!item.videoPath) return { ok: false };
    if (item.videoPath && !isVideoPath(item.videoPath, item.id)) return { ok: false };
  }
  const db = await getDb();
  await db.insert(inbox).values(
    parsed.data.map((item) => {
      const date = parseDate(item.date);
      return {
        ...item,
        clipPath: item.clipPath ?? null,
        kind: item.kind ?? "photo",
        videoPath: item.videoPath ?? null,
        duration: item.duration ?? null,
        ownerId: viewer.id,
        takenAt: item.takenAt ? new Date(`${item.takenAt}Z`) : null,
        date: date.precision === "none" ? null : item.date,
        dateSource: date.precision === "none" ? null : item.dateSource,
        // The family's own words from the chat come first; the AI suggests words only where there are none.
        words: item.chatText ?? "",
        aiDone: false,
      };
    }),
  );
  revalidatePath("/inbox");
  return { ok: true };
}

export async function inboxCounts(): Promise<{ waiting: number; unsorted: number }> {
  const viewer = await requireMember();
  const db = await getDb();
  const rows = await db
    .select({ waiting: sql<number>`count(*)::int`, unsorted: sql<number>`count(*) filter (where not ${inbox.aiDone})::int` })
    .from(inbox)
    .where(eq(inbox.ownerId, viewer.id));
  return { waiting: rows[0]?.waiting ?? 0, unsorted: rows[0]?.unsorted ?? 0 };
}

async function base64Of(file: string): Promise<string | null> {
  const media = await readMedia(file);
  if (!media || media === "unsatisfiable") return null;
  const buffer = Buffer.isBuffer(media.body) ? media.body : Buffer.from(await new Response(media.body).arrayBuffer());
  return buffer.toString("base64");
}

/**
 * The AI looks at the next few unsorted photos of mine: what they are, a few words, a year when
 * there is no date. Called again and again by the import page while it is open.
 */
export async function sortNextInbox(lang: Lang): Promise<{ ok: true; sorted: number; left: number } | { ok: false; error: string }> {
  const viewer = await requireMember();
  if (!isLang(lang)) return { ok: false, error: "invalid" };
  const db = await getDb();
  const batch = await db
    .select()
    .from(inbox)
    .where(and(eq(inbox.ownerId, viewer.id), eq(inbox.aiDone, false)))
    .orderBy(inbox.createdAt)
    .limit(6);
  if (batch.length === 0) return { ok: true, sorted: 0, left: 0 };
  if (!aiEnabled()) return { ok: false, error: "off" };

  const photos = [];
  for (const [index, row] of batch.entries()) {
    const jpegBase64 = await base64Of(row.thumbPath);
    if (jpegBase64) photos.push({ index, jpegBase64, date: row.date, chatText: row.chatText, chatFrom: row.chatFrom, video: row.kind === "video" });
  }
  const settingsRow = await getSettings(db);
  const [ppl, plc] = await Promise.all([db.select({ name: people.name }).from(people), db.select({ name: places.name }).from(places)]);
  try {
    const sorted = photos.length
      ? await sortImportedPhotos(
          db,
          photos,
          { name: settingsRow?.name ?? "", born: settingsRow?.born ?? null, died: settingsRow?.died ?? null, people: ppl.map((p) => p.name), places: plc.map((p) => p.name) },
          lang,
          viewer.id,
        )
      : [];
    for (const [index, row] of batch.entries()) {
      const answer = sorted.find((item) => item.index === index);
      // A photo of a photo loses the day it was photographed again (lib/import/sorted-date.ts).
      const dated = sortedDate(row, answer);
      await db
        .update(inbox)
        .set({
          aiDone: true,
          words: row.words || answer?.words || "",
          tags: answer?.keywords ?? row.tags,
          aiNote: answer?.description || row.aiNote,
          flag: row.flag ?? (answer && answer.kind !== "memory" ? answer.kind : null),
          care: answer?.care ?? row.care,
          careReason: answer?.care ? answer.careReason || null : row.careReason,
          date: dated.date,
          approx: dated.approx,
          dateSource: dated.dateSource,
          reprint: dated.reprint,
          quality: answer?.quality ?? row.quality,
        })
        .where(eq(inbox.id, row.id));
    }
  } catch (error) {
    return { ok: false, error: error instanceof AiError ? error.message : "failed" };
  }
  const left = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(inbox)
    .where(and(eq(inbox.ownerId, viewer.id), eq(inbox.aiDone, false)));
  revalidatePath("/inbox");
  return { ok: true, sorted: batch.length, left: left[0]?.n ?? 0 };
}

/** My waiting photos, newest import first, for the "To review" page. */
/** One import of a whole life fits on one screen (sorted, grouped and counted together). */
const INBOX_SCREEN = 2000;

export async function myInbox(limit = INBOX_SCREEN) {
  const viewer = await requireMember();
  const db = await getDb();
  return db.select().from(inbox).where(eq(inbox.ownerId, viewer.id)).orderBy(desc(inbox.createdAt)).limit(Math.min(INBOX_SCREEN, limit));
}

const edits = z.record(z.string().regex(ID), z.object({ words: z.string().max(4000).optional() }));

/**
 * Sets the date of waiting photos (one, or all those chosen): a day, a month, a year (maybe
 * "around"), or none. Kept at once, so it stays when the list is left and opened again.
 */
export async function dateInbox(ids: unknown, input: unknown): Promise<{ ok: true; count: number } | { ok: false }> {
  const viewer = await requireMember();
  const parsedIds = z.array(z.string().regex(ID)).min(1).max(500).safeParse(ids);
  const parsed = z
    .object({ date: z.string().regex(/^\d{4}(-\d{2}(-\d{2})?)?$/).nullable(), approx: z.boolean() })
    .safeParse(input);
  if (!parsedIds.success || !parsed.success) return { ok: false };
  const { date } = parsed.data;
  const db = await getDb();
  const rows = await db
    .update(inbox)
    .set({ date, approx: date?.length === 4 ? parsed.data.approx : false, dateSource: date ? "person" : null })
    .where(and(eq(inbox.ownerId, viewer.id), inArray(inbox.id, parsedIds.data)))
    .returning({ id: inbox.id });
  revalidatePath("/inbox");
  return { ok: true, count: rows.length };
}

/**
 * "It is not a photo of a photo": the camera's date (and place) are the memory's again. Without a
 * camera date the date stays as it is.
 */
export async function notReprint(id: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireMember();
  const parsed = z.string().regex(ID).safeParse(id);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  const row = (await db.select().from(inbox).where(and(eq(inbox.ownerId, viewer.id), eq(inbox.id, parsed.data))).limit(1))[0];
  if (!row) return { ok: false };
  const camera = row.takenAt ? cameraDay(row.takenAt) : null;
  await db
    .update(inbox)
    .set({ reprint: false, ...(camera ? { date: camera, approx: false, dateSource: "camera" } : {}) })
    .where(eq(inbox.id, row.id));
  revalidatePath("/inbox");
  return { ok: true };
}

/** A camera clock kept as UTC wall time (lib/import) back to its day, "YYYY-MM-DD". */
function cameraDay(at: Date): string {
  return at.toISOString().slice(0, 10);
}

/** Turns waiting photos into memories the family sees, with the words and dates as they stand. */
export async function publishInbox(ids: unknown, changes: unknown = {}): Promise<{ ok: true; count: number } | { ok: false }> {
  const viewer = await requireMember();
  const parsedIds = z.array(z.string().regex(ID)).min(1).max(500).safeParse(ids);
  const parsedEdits = edits.safeParse(changes);
  if (!parsedIds.success || !parsedEdits.success) return { ok: false };
  const db = await getDb();
  const rows = await db.select().from(inbox).where(and(eq(inbox.ownerId, viewer.id), inArray(inbox.id, parsedIds.data)));
  for (const row of rows) {
    const change = parsedEdits.data[row.id] ?? {};
    const date = parseDate(row.date, row.approx);
    await db.insert(memories).values({
      id: row.id,
      kind: row.kind === "video" && row.videoPath ? "video" : "photo",
      videoPath: row.videoPath,
      duration: row.duration,
      text: (change.words ?? row.words).trim(),
      precision: date.precision,
      approx: date.approx,
      year: date.year,
      month: date.month,
      day: date.day,
      // A photo of a photo: when and where it was photographed again is not the memory's.
      takenAt: row.reprint ? null : row.takenAt,
      lat: row.reprint ? null : row.lat,
      lng: row.reprint ? null : row.lng,
      fullPath: row.fullPath,
      thumbPath: row.thumbPath,
      clipPath: row.clipPath,
      width: row.width,
      height: row.height,
      bytes: row.bytes,
      tags: row.tags,
      aiNote: row.aiNote,
      phash: row.phash,
      placeId: row.placeId,
      authorId: viewer.id,
    });
    // People chosen when bringing them in (a shared album), if they are still here.
    const personIds = row.personIds.length
      ? (await db.select({ id: people.id }).from(people).where(inArray(people.id, row.personIds))).map((person) => person.id)
      : [];
    if (personIds.length) await db.insert(memoryPeople).values(personIds.map((personId) => ({ memoryId: row.id, personId })));
    await db.delete(inbox).where(eq(inbox.id, row.id));
  }
  translateLater(rows.flatMap((row) => memoryRefs(row.id)), viewer.id);
  revalidatePath("/", "layout");
  return { ok: true, count: rows.length };
}

/** Keeps waiting photos aside (or brings them back to the list): they stay unpublished, only for me. */
export async function holdInbox(ids: unknown, held: boolean): Promise<{ ok: true; count: number } | { ok: false }> {
  const viewer = await requireMember();
  const parsed = z.array(z.string().regex(ID)).min(1).max(500).safeParse(ids);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  const rows = await db
    .update(inbox)
    .set({ held: !!held })
    .where(and(eq(inbox.ownerId, viewer.id), inArray(inbox.id, parsed.data)))
    .returning({ id: inbox.id });
  revalidatePath("/inbox");
  return { ok: true, count: rows.length };
}

/** Leaves waiting photos out: their files are deleted too. */
export async function discardInbox(ids: unknown): Promise<{ ok: true; count: number } | { ok: false }> {
  const viewer = await requireMember();
  const parsed = z.array(z.string().regex(ID)).min(1).max(500).safeParse(ids);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  const rows = await db
    .select({ id: inbox.id, fullPath: inbox.fullPath, thumbPath: inbox.thumbPath, clipPath: inbox.clipPath, videoPath: inbox.videoPath })
    .from(inbox)
    .where(and(eq(inbox.ownerId, viewer.id), inArray(inbox.id, parsed.data)));
  if (rows.length === 0) return { ok: true, count: 0 };
  await deleteMedia(rows.flatMap((row) => [row.fullPath, row.thumbPath, row.clipPath, row.videoPath]));
  await db.delete(inbox).where(inArray(inbox.id, rows.map((row) => row.id)));
  revalidatePath("/inbox");
  return { ok: true, count: rows.length };
}
