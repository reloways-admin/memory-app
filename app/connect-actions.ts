"use server";

import { and, asc, eq, gte, inArray, isNull, lte, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireArchive } from "@/lib/calm-access";
import { getDb, type Db } from "@/lib/db/client";
import { eventInbox, eventTitles, inbox, linkInbox, members, memories } from "@/lib/db/schema";
import { SHOWN } from "@/lib/memories";
import { newId } from "@/lib/ids";
import { nameEvent, nameEventQuietly } from "@/app/actions";
import { suggestYearlyDays } from "@/lib/holiday-data";

/**
 * Connections between a chat and everything else here: where the two were on which day (for that
 * day's photos without a place, whoever added them), and the events the chat tells about (named
 * on the timeline over everyone's photos of those days). All are suggestions for whoever brought
 * the chat; an event can also be put to the whole family (/help/days): "were you there? photos?".
 */

const ID = /^[a-z0-9]{8,20}$/;
const DAY = /^\d{4}-\d{2}-\d{2}$/;

/** Memories (photos and videos) of one day that have no place yet, whoever added them. */
const onDay = (day: string) => {
  const [y, m, d] = day.split("-").map(Number);
  return and(eq(memories.year, y), eq(memories.month, m), eq(memories.day, d), eq(memories.precision, "day"), inArray(memories.kind, ["photo", "video"]));
};

/** The day as a number, to compare memories' year, month and day with a span. */
const dayNumber = sql<number>`(${memories.year} * 10000 + ${memories.month} * 100 + ${memories.day})`;
const asNumber = (day: string) => Number(day.replaceAll("-", ""));

const input = z.object({
  chatApp: z.enum(["whatsapp", "telegram"]),
  chatName: z.string().trim().max(80).nullable(),
  places: z.array(z.object({ day: z.string().regex(DAY), place: z.string().trim().min(1).max(120), why: z.string().max(300) })).max(2000),
  events: z
    .array(
      z.object({
        from: z.string().regex(DAY),
        to: z.string().regex(DAY),
        name: z.string().trim().min(1).max(80),
        kind: z.enum(["trip", "visit", "celebration", "first", "other"]),
        place: z.string().trim().max(120).nullable(),
        why: z.string().max(300),
      }),
    )
    .max(500),
  yearly: z
    .array(z.object({ day: z.string().regex(DAY), title: z.string().trim().min(1).max(60), kind: z.enum(["birthday", "anniversary", "other"]), why: z.string().max(300) }))
    .max(100)
    .default([]),
});

/**
 * What a read chat says about places and events becomes suggestions in my "To review"; the days
 * it shows coming back every year wait for a member's yes on /help/days.
 */
export async function suggestFromChat(data: unknown): Promise<{ ok: boolean; places: number; events: number; yearly: number }> {
  const viewer = await requireArchive();
  const parsed = input.safeParse(data);
  if (!parsed.success) return { ok: false, places: 0, events: 0, yearly: 0 };
  const { chatApp, chatName, places, events, yearly } = parsed.data;
  const db = await getDb();
  let placed = 0;
  for (const { day, place, why } of places) {
    const kept = await db.select({ id: memories.id }).from(memories).where(and(onDay(day), isNull(memories.placeId))).limit(500);
    const waiting = await db.select({ id: inbox.id }).from(inbox).where(and(eq(inbox.ownerId, viewer.id), eq(inbox.date, day), isNull(inbox.place))).limit(500);
    for (const [targetKind, rows] of [["memory", kept], ["inbox", waiting]] as const) {
      for (const row of rows) {
        const existing = (await db.select({ id: linkInbox.id, place: linkInbox.place }).from(linkInbox).where(and(eq(linkInbox.ownerId, viewer.id), eq(linkInbox.targetKind, targetKind), eq(linkInbox.targetId, row.id))).limit(1))[0];
        if (existing) {
          if (!existing.place) await db.update(linkInbox).set({ place }).where(eq(linkInbox.id, existing.id));
        } else {
          await db.insert(linkInbox).values({ id: newId(), ownerId: viewer.id, targetKind, targetId: row.id, chatApp, chatName, sentAt: new Date(`${day}T12:00:00Z`), place, why: why || null, approx: false });
        }
        placed++;
      }
    }
  }
  let eventsAdded = 0;
  for (const event of events) {
    const toDay = event.to <= event.from ? event.from : event.to;
    // The same days from the same chat are suggested once, also when the chat is read again.
    const twice = (
      await db
        .select({ id: eventInbox.id })
        .from(eventInbox)
        .where(and(eq(eventInbox.ownerId, viewer.id), eq(eventInbox.chatApp, chatApp), chatName ? eq(eventInbox.chatName, chatName) : isNull(eventInbox.chatName), eq(eventInbox.fromDay, event.from), eq(eventInbox.toDay, toDay)))
        .limit(1)
    )[0];
    if (twice) continue;
    await db.insert(eventInbox).values({ id: newId(), ownerId: viewer.id, fromDay: event.from, toDay, name: event.name, kind: event.kind, place: event.place, why: event.why || null, chatApp, chatName });
    eventsAdded++;
  }
  const yearlyAdded = await suggestYearlyDays(db, viewer.id, yearly);
  revalidatePath("/", "layout");
  return { ok: true, places: placed, events: eventsAdded, yearly: yearlyAdded };
}

/** `ids` are the memories of `thumbs`, in the same order (a tap opens the photo). */
/** `large`: each shown one's photo large, its video and its Live Photo seconds (paths), for the side panel. */
export type SpanPhotos = {
  count: number;
  thumbs: string[];
  ids: string[];
  large: { full: string | null; video: string | null; clip: string | null }[];
  authors: { name: string; n: number }[];
  firstDay: string | null;
};

/** Everyone's photos and videos from these days: how many, a few to see, and who added them. */
async function photosIn(db: Db, from: string, to: string): Promise<SpanPhotos> {
  const rows = await db
    .select({ id: memories.id, thumb: memories.thumbPath, full: memories.fullPath, video: memories.videoPath, clip: memories.clipPath, author: members.name, year: memories.year, month: memories.month, day: memories.day })
    .from(memories)
    .leftJoin(members, eq(members.id, memories.authorId))
    .where(and(SHOWN, eq(memories.precision, "day"), inArray(memories.kind, ["photo", "video"]), gte(dayNumber, asNumber(from)), lte(dayNumber, asNumber(to))))
    .orderBy(asc(dayNumber), asc(memories.takenAt))
    .limit(400);
  const authors = new Map<string, number>();
  for (const row of rows) authors.set(row.author ?? "?", (authors.get(row.author ?? "?") ?? 0) + 1);
  const first = rows[0];
  const pad = (n: number | null) => String(n ?? 0).padStart(2, "0");
  const shown = rows.flatMap((row) => (row.thumb ? [{ id: row.id, thumb: row.thumb, full: row.full, video: row.video, clip: row.clip }] : [])).slice(0, 6);
  return {
    count: rows.length,
    thumbs: shown.map((row) => row.thumb),
    ids: shown.map((row) => row.id),
    large: shown.map((row) => ({ full: row.full, video: row.video, clip: row.clip })),
    authors: [...authors.entries()].sort((a, b) => b[1] - a[1]).map(([name, n]) => ({ name, n })),
    firstDay: first ? `${first.year}-${pad(first.month)}-${pad(first.day)}` : null,
  };
}

/** Each one's photos, twenty at a time: hundreds of questions at once overflow the local database. */
async function inTurns<T, R>(items: T[], work: (item: T) => Promise<R>, size = 20): Promise<R[]> {
  const out: R[] = [];
  for (let start = 0; start < items.length; start += size) out.push(...(await Promise.all(items.slice(start, start + size).map(work))));
  return out;
}

export async function myEventInbox() {
  const viewer = await requireArchive();
  const db = await getDb();
  const rows = await db.select().from(eventInbox).where(eq(eventInbox.ownerId, viewer.id)).orderBy(asc(eventInbox.fromDay)).limit(500);
  return inTurns(rows, async (row) => ({ ...row, photos: await photosIn(db, row.fromDay, row.toDay) }));
}

/** Events put to the whole family, from anyone's chats: "were you there? do you have photos?". */
export async function familyAsks() {
  await requireArchive();
  const db = await getDb();
  const rows = await db.select().from(eventInbox).where(eq(eventInbox.asked, true)).orderBy(asc(eventInbox.fromDay)).limit(200);
  return inTurns(rows, async (row) => ({ id: row.id, fromDay: row.fromDay, toDay: row.toDay, name: row.name, place: row.place, kind: row.kind, photos: await photosIn(db, row.fromDay, row.toDay) }));
}

/**
 * Names those days on the timeline (under the first day that has photos, so everyone's photos of
 * them sit in one named group); a trip is kept as one trip. Done by a member, like any name.
 */
export async function applyEvents(ids: unknown, names: unknown = {}, quiet: unknown = false): Promise<{ ok: true; count: number } | { ok: false }> {
  const viewer = await requireArchive();
  const parsed = z.array(z.string().regex(ID)).min(1).max(500).safeParse(ids);
  const named = z.record(z.string().regex(ID), z.string().max(80)).safeParse(names);
  if (!parsed.success || !named.success) return { ok: false };
  const db = await getDb();
  // My own suggestions, and any put to the family.
  const rows = (await db.select().from(eventInbox).where(inArray(eventInbox.id, parsed.data))).filter((row) => row.ownerId === viewer.id || row.asked);
  for (const row of rows) {
    const day = (await photosIn(db, row.fromDay, row.toDay)).firstDay ?? row.fromDay;
    const name = (named.data[row.id] ?? row.name).trim();
    if (name) {
      if (quiet === true) await nameEventQuietly(day, name, row.toDay);
      else await nameEvent(day, name);
    }
    if (row.kind === "trip") await db.update(eventTitles).set({ kind: "trip" }).where(eq(eventTitles.day, day));
    await db.delete(eventInbox).where(eq(eventInbox.id, row.id));
  }
  // From "To review" (quiet) the list updates itself; reloading all of it kept every button waiting.
  if (quiet !== true) revalidatePath("/", "layout");
  return { ok: true, count: rows.length };
}

/** Puts events to the whole family (or takes them back), on /help/days. */
export async function askFamily(ids: unknown, asked: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  const parsed = z.object({ ids: z.array(z.string().regex(ID)).min(1).max(500), asked: z.boolean() }).safeParse({ ids, asked });
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  await db.update(eventInbox).set({ asked: parsed.data.asked }).where(and(eq(eventInbox.ownerId, viewer.id), inArray(eventInbox.id, parsed.data.ids)));
  return { ok: true };
}

export async function dismissEvents(ids: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  const parsed = z.array(z.string().regex(ID)).min(1).max(500).safeParse(ids);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  await db.delete(eventInbox).where(and(eq(eventInbox.ownerId, viewer.id), inArray(eventInbox.id, parsed.data)));
  return { ok: true };
}
