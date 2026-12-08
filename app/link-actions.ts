"use server";

import { and, eq, inArray, isNotNull } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { reachOf, requireArchive, visibleWhere } from "@/lib/calm-access";
import { inSelection } from "@/lib/calm";
import { getDb, type Db } from "@/lib/db/client";
import { inbox, linkInbox, memories, places } from "@/lib/db/schema";
import { AiError, aiEnabled, fakeAi, photosFromChat, type PhotoFromChat } from "@/lib/ai";
import { getSettings } from "@/lib/memories";
import { hashDistance, DUPLICATE_DISTANCE } from "@/lib/import/phash";
import { findPlace } from "@/lib/import/places";
import { namesLater } from "@/lib/translate-run";
import { isLang } from "@/lib/i18n/messages";
import { newId } from "@/lib/ids";
import { parseDate } from "@/lib/dates";

/**
 * The smart link between a chat and the photos already here (components/import/ChatImport.tsx):
 * a photo in the chat is recognised by its picture fingerprint (as the photo import does), and
 * what the chat tells about it (the day it was sent, the words with it, and, read by the AI, when
 * it was taken and where) is suggested for what the photo is missing. The suggestions wait in the
 * bringer's "To review" (components/import/LinkReview.tsx); applying fills only what is missing.
 */

const ID = /^[a-z0-9]{8,20}$/;
const HASH = /^[0-9a-f]{16}$/;

export type PhotoMatch = {
  key: string;
  kind: "memory" | "inbox";
  id: string;
  full: string | null;
  thumb: string | null;
  width: number | null;
  height: number | null;
  missingDate: boolean;
  /** No date at all (not even an "around" one): only then is the day it was sent a fair guess. */
  noDate: boolean;
  missingWords: boolean;
  missingPlace: boolean;
};

/** Which of these chat photos are already here (published, or waiting in my own list), and what each is missing. */
export async function matchPhotos(prints: unknown): Promise<PhotoMatch[]> {
  const viewer = await requireArchive();
  const parsed = z.array(z.object({ key: z.string().max(40), marks: z.array(z.string().regex(HASH)).min(1).max(4) })).max(10_000).safeParse(prints);
  if (!parsed.success || parsed.data.length === 0) return [];
  const db = await getDb();
  const [kept, waiting] = await Promise.all([
    db
      .select({ id: memories.id, phash: memories.phash, precision: memories.precision, approx: memories.approx, text: memories.text, placeId: memories.placeId, full: memories.fullPath, thumb: memories.thumbPath, width: memories.width, height: memories.height })
      .from(memories)
      // Only what they may see: a photo hidden from the family is not found as "already here".
      .where(and(isNotNull(memories.phash), inArray(memories.kind, ["photo", "video"]), visibleWhere(await reachOf(db, await getSettings(db), viewer)))),
    db
      .select({ id: inbox.id, phash: inbox.phash, date: inbox.date, words: inbox.words, place: inbox.place, full: inbox.fullPath, thumb: inbox.thumbPath, width: inbox.width, height: inbox.height })
      .from(inbox)
      .where(and(eq(inbox.ownerId, viewer.id), isNotNull(inbox.phash))),
  ]);
  const near = (marks: string[], hash: string | null) => !!hash && marks.some((mark) => hashDistance(mark, hash) <= DUPLICATE_DISTANCE);
  const out: PhotoMatch[] = [];
  for (const print of parsed.data) {
    const memory = kept.find((row) => near(print.marks, row.phash));
    if (memory) {
      out.push({ key: print.key, kind: "memory", id: memory.id, full: memory.full, thumb: memory.thumb, width: memory.width, height: memory.height, missingDate: memory.precision === "none" || memory.approx, noDate: memory.precision === "none", missingWords: !memory.text.trim(), missingPlace: !memory.placeId });
      continue;
    }
    const waitingRow = waiting.find((row) => near(print.marks, row.phash));
    if (waitingRow) {
      out.push({ key: print.key, kind: "inbox", id: waitingRow.id, full: waitingRow.full, thumb: waitingRow.thumb, width: waitingRow.width, height: waitingRow.height, missingDate: !waitingRow.date, noDate: !waitingRow.date, missingWords: !waitingRow.words.trim(), missingPlace: !waitingRow.place });
    }
  }
  return out;
}

/** Whether the AI can read the messages around the photos here. */
export async function chatPhotosAiOn(): Promise<boolean> {
  await requireArchive();
  return aiEnabled() || fakeAi();
}

const aroundItem = z.object({
  key: z.string().max(40),
  sentAt: z.string().max(25).nullable(),
  sender: z.string().max(80),
  caption: z.string().max(2000),
  around: z.array(z.string().max(1400)).max(30),
});

/** The AI reads the messages around up to 40 photos at a time and says what they tell about each. */
export async function readAroundPhotos(items: unknown, lang: unknown): Promise<{ ok: true; photos: PhotoFromChat[] } | { ok: false; error: string }> {
  const viewer = await requireArchive();
  const parsed = z.array(aroundItem).min(1).max(40).safeParse(items);
  if (!parsed.success) return { ok: false, error: "invalid" };
  const db = await getDb();
  const settings = await getSettings(db);
  if (!settings) return { ok: false, error: "invalid" };
  try {
    const photos = await photosFromChat(db, parsed.data, { name: settings.name, born: settings.born, died: settings.died, people: [], places: [] }, typeof lang === "string" && isLang(lang) ? lang : "en", viewer.id);
    return { ok: true, photos };
  } catch (error) {
    return { ok: false, error: error instanceof AiError ? error.message : "The AI could not read this part." };
  }
}

const suggestion = z.object({
  targetKind: z.enum(["memory", "inbox"]),
  targetId: z.string().regex(ID),
  chatApp: z.enum(["whatsapp", "telegram"]),
  chatName: z.string().trim().max(80).nullable(),
  sentAt: z.string().regex(/^\d{4}-\d{2}-\d{2}T\d{2}:\d{2}:\d{2}$/).nullable(),
  sender: z.string().trim().max(80).nullable(),
  date: z.string().regex(/^\d{4}(-\d{2}(-\d{2})?)?$/).nullable(),
  approx: z.boolean(),
  dateBasis: z.enum(["sent", "chat"]).nullable(),
  words: z.string().trim().max(2000).nullable(),
  place: z.string().trim().max(120).nullable(),
  why: z.string().trim().max(300).nullable(),
});

/** Suggestions from a chat join the bringer's "To review" (one per photo: a newer one replaces an older). */
export async function addLinkSuggestions(list: unknown): Promise<{ ok: boolean; count: number }> {
  const viewer = await requireArchive();
  const parsed = z.array(suggestion).min(1).max(5000).safeParse(list);
  if (!parsed.success) return { ok: false, count: 0 };
  const db = await getDb();
  // Only about a photo they may see (lib/calm.ts: seesMemory), or one waiting in their own "To review".
  const reach = await reachOf(db, await getSettings(db), viewer);
  const memoryIds = parsed.data.filter((item) => item.targetKind === "memory").map((item) => item.targetId);
  const inboxIds = parsed.data.filter((item) => item.targetKind === "inbox").map((item) => item.targetId);
  const [seen, mine] = await Promise.all([
    memoryIds.length ? db.select({ id: memories.id }).from(memories).where(and(inArray(memories.id, memoryIds), visibleWhere(reach))) : [],
    inboxIds.length ? db.select({ id: inbox.id }).from(inbox).where(and(inArray(inbox.id, inboxIds), eq(inbox.ownerId, viewer.id))) : [],
  ]);
  const allowed = new Set([...seen, ...mine].map((row) => row.id));
  const useful = parsed.data.filter((item) => (item.date || item.words || item.place) && allowed.has(item.targetId));
  for (const item of useful) {
    await db.delete(linkInbox).where(and(eq(linkInbox.ownerId, viewer.id), eq(linkInbox.targetKind, item.targetKind), eq(linkInbox.targetId, item.targetId)));
    await db.insert(linkInbox).values({ ...item, id: newId(), ownerId: viewer.id, sentAt: item.sentAt ? new Date(`${item.sentAt}Z`) : null });
  }
  revalidatePath("/", "layout");
  return { ok: true, count: useful.length };
}

/** Who sees the photo a suggestion is about: in the selection, hidden; null while it waits in my own "To review". */
type Seen = { selection: boolean; hidden: boolean } | null;

/** My waiting suggestions, with the photo each is about and what it has now. */
export async function myLinkInbox() {
  const viewer = await requireArchive();
  const db = await getDb();
  const rows = await db.select().from(linkInbox).where(eq(linkInbox.ownerId, viewer.id)).limit(5000);
  const reach = await reachOf(db, await getSettings(db), viewer);
  const memoryIds = rows.filter((row) => row.targetKind === "memory").map((row) => row.targetId);
  const inboxIds = rows.filter((row) => row.targetKind === "inbox").map((row) => row.targetId);
  const [kept, waiting] = await Promise.all([
    memoryIds.length
      ? db
          .select({ id: memories.id, thumb: memories.thumbPath, full: memories.fullPath, video: memories.videoPath, clip: memories.clipPath, precision: memories.precision, approx: memories.approx, year: memories.year, month: memories.month, day: memories.day, text: memories.text, placeId: memories.placeId, calm: memories.calm, kind: memories.kind, hiddenAt: memories.hiddenAt })
          .from(memories)
          // Only what they may see: a photo hidden since is left out.
          .where(and(inArray(memories.id, memoryIds), visibleWhere(reach)))
      : [],
    inboxIds.length
      ? db.select({ id: inbox.id, thumb: inbox.thumbPath, full: inbox.fullPath, video: inbox.videoPath, clip: inbox.clipPath, date: inbox.date, words: inbox.words, place: inbox.place }).from(inbox).where(and(inArray(inbox.id, inboxIds), eq(inbox.ownerId, viewer.id)))
      : [],
  ]);
  return rows.flatMap((row) => {
    if (row.targetKind === "memory") {
      const target = kept.find((memory) => memory.id === row.targetId);
      if (!target) return [];
      // Who sees the photo (app/inbox/page.tsx says so beside it): what is added shows wherever it shows.
      const seen = { selection: inSelection({ calm: target.calm, kind: target.kind }), hidden: !!target.hiddenAt } as Seen;
      return [{ ...row, seen, thumb: target.thumb, full: target.full, video: target.video, clip: target.clip, now: { precision: target.precision, approx: target.approx, year: target.year, month: target.month, day: target.day, words: target.text, hasPlace: !!target.placeId } }];
    }
    const target = waiting.find((item) => item.id === row.targetId);
    if (!target) return [];
    const date = parseDate(target.date);
    // Still waiting in my own "To review": nobody else sees it yet.
    return [{ ...row, seen: null as Seen, thumb: target.thumb, full: target.full, video: target.video, clip: target.clip, now: { precision: date.precision, approx: date.approx, year: date.year, month: date.month, day: date.day, words: target.words, hasPlace: !!target.place } }];
  });
}

/** A place by name: the one here by that name (in any language), else a new one. */
async function placeNamed(db: Db, name: string, viewerId: string): Promise<string> {
  const all = await db.select({ id: places.id, name: places.name, names: places.names }).from(places).limit(2000);
  const found = findPlace(name, all);
  if (found) return found.id;
  const id = newId();
  await db.insert(places).values({ id, name, createdBy: viewerId });
  namesLater(viewerId);
  return id;
}

/** Applies suggestions: only what each photo is missing is filled (a date, its words, a place). */
export async function applyLinks(ids: unknown): Promise<{ ok: true; count: number } | { ok: false }> {
  const viewer = await requireArchive();
  const parsed = z.array(z.string().regex(ID)).min(1).max(5000).safeParse(ids);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  const rows = await db.select().from(linkInbox).where(and(eq(linkInbox.ownerId, viewer.id), inArray(linkInbox.id, parsed.data)));
  const reach = await reachOf(db, await getSettings(db), viewer);
  for (const row of rows) {
    if (row.targetKind === "memory") {
      const target = (
        await db
          .select({ precision: memories.precision, approx: memories.approx, text: memories.text, placeId: memories.placeId })
          .from(memories)
          .where(and(eq(memories.id, row.targetId), visibleWhere(reach)))
          .limit(1)
      )[0];
      if (target) {
        const set: Partial<typeof memories.$inferInsert> = {};
        if (row.date && (target.precision === "none" || target.approx)) {
          const date = parseDate(row.date, row.approx);
          Object.assign(set, { precision: date.precision, approx: date.approx, year: date.year, month: date.month, day: date.day, yearBy: null });
        }
        if (row.words && !target.text.trim()) set.text = row.words;
        if (row.place && !target.placeId) set.placeId = await placeNamed(db, row.place, viewer.id);
        if (Object.keys(set).length) await db.update(memories).set({ ...set, updatedAt: new Date() }).where(eq(memories.id, row.targetId));
      }
    } else {
      const target = (await db.select({ date: inbox.date, words: inbox.words, place: inbox.place }).from(inbox).where(and(eq(inbox.ownerId, viewer.id), eq(inbox.id, row.targetId))).limit(1))[0];
      if (target) {
        const set: Partial<typeof inbox.$inferInsert> = {
          ...(row.date && !target.date ? { date: row.date, approx: row.approx, dateSource: "chat" } : {}),
          ...(row.words && !target.words.trim() ? { words: row.words } : {}),
          ...(row.place && !target.place ? { place: row.place, placeBasis: "person", placeDone: true } : {}),
        };
        // A photo that already has all the chat says needs nothing: an empty update is an error, and
        // the suggestion stayed (it is still taken away below).
        if (Object.keys(set).length) await db.update(inbox).set(set).where(eq(inbox.id, row.targetId));
      }
    }
    await db.delete(linkInbox).where(eq(linkInbox.id, row.id));
  }
  return { ok: true, count: rows.length };
}

/** Takes the place out of a suggestion (it is not where the photo was taken); its date and words stay to apply. */
export async function dropLinkPlace(id: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  const parsed = z.string().regex(ID).safeParse(id);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  await db.update(linkInbox).set({ place: null }).where(and(eq(linkInbox.ownerId, viewer.id), eq(linkInbox.id, parsed.data)));
  return { ok: true };
}

/** Takes the words out of a suggestion (they stay in the chat, not under the photo); its date and place stay to apply. */
export async function dropLinkWords(id: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  const parsed = z.string().regex(ID).safeParse(id);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  await db.update(linkInbox).set({ words: null }).where(and(eq(linkInbox.ownerId, viewer.id), eq(linkInbox.id, parsed.data)));
  return { ok: true };
}

export async function dismissLinks(ids: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  const parsed = z.array(z.string().regex(ID)).min(1).max(5000).safeParse(ids);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  await db.delete(linkInbox).where(and(eq(linkInbox.ownerId, viewer.id), inArray(linkInbox.id, parsed.data)));
  return { ok: true };
}
