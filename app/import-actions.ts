"use server";

import { and, asc, desc, eq, inArray, isNotNull, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { keptInsideYear, sortedDate } from "@/lib/import/sorted-date";
import { reachOf, requireArchive, visibleWhere } from "@/lib/calm-access";
import { isPublicDemo } from "@/lib/demo";
import { freshIds } from "@/lib/media-access";
import { getDb } from "@/lib/db/client";
import { inbox, memories, memoryPeople, people, places } from "@/lib/db/schema";
import { parseDate, type Lang } from "@/lib/dates";
import { isLang } from "@/lib/i18n/messages";
import { getSettings } from "@/lib/memories";
import { deleteMedia, isBestPath, isClipPath, isSafeMediaPath, isVideoPath, readMedia, VIDEO_MAX_BYTES } from "@/lib/storage";
import { AiError, aiEnabled, sortImportedPhotos, suggestPlaces } from "@/lib/ai";
import { byTime, clueLine, findPlace, knownLine, type KnownPlace, type PlaceClue, type PlaceNames } from "@/lib/import/places";
import { namesLater } from "@/lib/translate-run";
import { newId } from "@/lib/ids";
import { countryAt, geoProvider, spotAt, spotsLater } from "@/lib/geo";
import { spotLabel, spotSchema } from "@/lib/geo-shape";
import { memoryRefs } from "@/lib/translate";
import { translateLater } from "@/lib/translate-run";
import { alertLater } from "@/lib/alerts";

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
  const viewer = await requireArchive();
  const db = await getDb();
  const seen = visibleWhere(await reachOf(db, await getSettings(db), viewer));
  const [kept, waiting] = await Promise.all([
    // Only photos they may see: a photo hidden from the family is not even said to be here.
    db.select({ phash: memories.phash }).from(memories).where(and(isNotNull(memories.phash), seen)),
    db.select({ phash: inbox.phash }).from(inbox).where(isNotNull(inbox.phash)),
  ]);
  return [...kept, ...waiting].map((row) => row.phash!).filter((hash) => HASH.test(hash));
}

const incoming = z.object({
  id: z.string().regex(ID),
  source: z.enum(["files", "folder", "telegram", "whatsapp"]),
  fileName: z.string().max(300).nullable(),
  fullPath: z.string().max(200),
  thumbPath: z.string().max(200),
  /** A Live Photo's clip, brought in with its photo (m/<id>/live.mov). */
  clipPath: z.string().max(200).nullable().optional(),
  /** The photo in high quality, for downloading (m/<id>/best.jpg), when one was kept. */
  bestPath: z.string().max(200).nullable().optional(),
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
  const viewer = await requireArchive();
  if (isPublicDemo()) return { ok: false }; // The public demo takes no uploads (lib/demo.ts).
  const parsed = z.array(incoming).min(1).max(20).safeParse(items);
  if (!parsed.success) return { ok: false };
  for (const item of parsed.data) {
    if (!isSafeMediaPath(item.fullPath) || !isSafeMediaPath(item.thumbPath)) return { ok: false };
    if (item.fullPath !== `m/${item.id}/full.jpg` || item.thumbPath !== `m/${item.id}/thumb.jpg`) return { ok: false };
    if (item.clipPath && !isClipPath(item.clipPath, item.id)) return { ok: false };
    if (item.bestPath && !isBestPath(item.bestPath, item.id)) return { ok: false };
    if ((item.kind === "video") !== !!item.videoPath) return { ok: false };
    if (item.videoPath && !isVideoPath(item.videoPath, item.id)) return { ok: false };
  }
  const db = await getDb();
  // Each in a folder of its own (prepareUploads): never another memory's or member's files.
  if (!(await freshIds(db, parsed.data.map((item) => item.id)))) return { ok: false };
  await db.insert(inbox).values(
    parsed.data.map((item) => {
      const date = parseDate(item.date);
      return {
        ...item,
        clipPath: item.clipPath ?? null,
        bestPath: item.bestPath ?? null,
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

/** A kept address without its country yet (found before countries were kept), when there is a map service. */
const needsCountry = sql`(${inbox.spotDone} and ${inbox.spot} is not null and ${inbox.spot} -> 'country' is null and ${geoProvider() !== null})`;

export async function inboxCounts(): Promise<{ waiting: number; unsorted: number; unplaced: number; unspotted: number }> {
  const viewer = await requireArchive();
  const db = await getDb();
  const rows = await db
    .select({
      waiting: sql<number>`count(*)::int`,
      unsorted: sql<number>`count(*) filter (where not ${inbox.aiDone})::int`,
      unplaced: sql<number>`count(*) filter (where ${inbox.aiDone} and not ${inbox.placeDone})::int`,
      // Addresses wait for the AI's look (to skip photos of photos) only when there is an AI. An
      // address found before countries were kept still waits for its country (lib/trips.ts).
      unspotted: aiEnabled()
        ? sql<number>`count(*) filter (where ${inbox.aiDone} and (not ${inbox.spotDone} or ${needsCountry}))::int`
        : sql<number>`count(*) filter (where not ${inbox.spotDone} or ${needsCountry})::int`,
    })
    .from(inbox)
    .where(eq(inbox.ownerId, viewer.id));
  return { waiting: rows[0]?.waiting ?? 0, unsorted: rows[0]?.unsorted ?? 0, unplaced: rows[0]?.unplaced ?? 0, unspotted: rows[0]?.unspotted ?? 0 };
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
  const viewer = await requireArchive();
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
    if (jpegBase64)
      photos.push({
        index,
        jpegBase64,
        date: row.date,
        chatText: row.chatText,
        chatFrom: row.chatFrom,
        video: row.kind === "video",
        location: row.lat !== null && row.lng !== null ? `${row.lat.toFixed(5)},${row.lng.toFixed(5)}` : null,
      });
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
      // A photo of a photo keeps its day; the AI's other year is only asked about (lib/import/sorted-date.ts).
      const dated = sortedDate(row, answer);
      // What the person wrote or set while the AI was looking wins: the AI's words only fill an
      // empty box, and its date only a date the person hasn't set, as they stand at this moment.
      const aiWords = answer?.words ?? "";
      await db
        .update(inbox)
        .set({
          aiDone: true,
          words: sql`case when ${inbox.words} = '' then ${aiWords} else ${inbox.words} end`,
          tags: answer?.keywords ?? row.tags,
          aiNote: answer?.description || row.aiNote,
          flag: row.flag ?? (answer && answer.kind !== "memory" ? answer.kind : null),
          care: answer?.care ?? row.care,
          careReason: answer?.care ? answer.careReason || null : row.careReason,
          reprint: dated.reprint,
          insideYear: dated.insideYear,
          quality: answer?.quality ?? row.quality,
          seenPlace: answer?.seenPlace ?? row.seenPlace,
        })
        .where(eq(inbox.id, row.id));
      await db
        .update(inbox)
        .set({ date: dated.date, approx: dated.approx, dateSource: dated.dateSource })
        .where(and(eq(inbox.id, row.id), sql`${inbox.dateSource} is distinct from 'person'`));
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

/** The places the album has, with where each is (its own point, else its photos' middle), for the AI and for matching. */
async function knownPlaces(db: Awaited<ReturnType<typeof getDb>>): Promise<(KnownPlace & { id: string })[]> {
  return db
    .select({
      id: places.id,
      name: places.name,
      names: places.names,
      lat: sql<number | null>`coalesce(${places.lat}, (select avg(${memories.lat}) from ${memories} where ${memories.placeId} = ${places.id}))`,
      lng: sql<number | null>`coalesce(${places.lng}, (select avg(${memories.lng}) from ${memories} where ${memories.placeId} = ${places.id}))`,
    })
    .from(places)
    .limit(300);
}

/**
 * The exact address at each photo's camera point (a venue when there is one, and its page on
 * Google Maps), once the AI has looked at them all (so a photo of a printed photo is known and
 * skipped). A map service answers: Google with a key, else OpenStreetMap (one question a second,
 * so about 20 photos per call); a spot already asked for is not asked again (lib/geo.ts).
 */
export async function spotNextInbox(): Promise<{ ok: true; spotted: number; left: number } | { ok: false; error: string }> {
  const viewer = await requireArchive();
  const db = await getDb();
  const mine = eq(inbox.ownerId, viewer.id);
  if (aiEnabled()) {
    const unsorted = await db.select({ n: sql<number>`count(*)::int` }).from(inbox).where(and(mine, eq(inbox.aiDone, false)));
    if ((unsorted[0]?.n ?? 0) > 0) return { ok: true, spotted: 0, left: 0 };
  }
  // Nothing to ask for: no point, a photo of a photo, or no map service.
  const nothing = geoProvider()
    ? sql`(${inbox.lat} is null or ${inbox.lng} is null or ${inbox.reprint})`
    : sql`true`;
  await db.update(inbox).set({ spotDone: true }).where(and(mine, eq(inbox.spotDone, false), nothing));
  const batch = await db
    .select({ id: inbox.id, lat: inbox.lat, lng: inbox.lng })
    .from(inbox)
    .where(and(mine, eq(inbox.spotDone, false)))
    .orderBy(inbox.createdAt)
    .limit(geoProvider() === "google" ? 60 : 20);
  for (const row of batch) {
    const spot = row.lat !== null && row.lng !== null ? await spotAt(db, row.lat, row.lng) : null;
    await db.update(inbox).set({ spot, spotDone: true }).where(eq(inbox.id, row.id));
  }
  // Then the country of addresses found before countries were kept (only the country is added).
  let countries = 0;
  const size = geoProvider() === "google" ? 60 : 20;
  if (geoProvider() && batch.length < size) {
    const rows = await db
      .select({ id: inbox.id, spot: inbox.spot })
      .from(inbox)
      .where(and(mine, needsCountry))
      .orderBy(inbox.createdAt, inbox.id)
      .limit(size - batch.length);
    for (const row of rows) {
      if (!row.spot) continue;
      const country = await countryAt(db, row.spot.lat, row.spot.lng);
      if (country === undefined) continue;
      await db.update(inbox).set({ spot: { ...row.spot, country } }).where(eq(inbox.id, row.id));
      countries++;
    }
  }
  const left = await db.select({ n: sql<number>`count(*)::int` }).from(inbox).where(and(mine, sql`(not ${inbox.spotDone} or ${needsCountry})`));
  if (batch.length || countries) revalidatePath("/inbox");
  return { ok: true, spotted: batch.length + countries, left: left[0]?.n ?? 0 };
}

/**
 * The AI says where the next photos of mine were taken (after it has looked at them all), from
 * everything known about each: the camera's location, what it saw in the photo, its words, and
 * photos taken close in time. Text only. The places it suggests are only names until published.
 */
export async function placeNextInbox(): Promise<{ ok: true; placed: number; left: number } | { ok: false; error: string }> {
  const viewer = await requireArchive();
  const db = await getDb();
  const mine = eq(inbox.ownerId, viewer.id);
  // Only once the AI has looked at every photo of mine, so photos close in time come in one go.
  // Only once the AI has looked at every photo, and the addresses are in, so it gets them too.
  const waiting = await db.select({ n: sql<number>`count(*)::int` }).from(inbox).where(and(mine, sql`(not ${inbox.aiDone} or not ${inbox.spotDone})`));
  if ((waiting[0]?.n ?? 0) > 0) return { ok: true, placed: 0, left: 0 };
  const batch = await db
    .select()
    .from(inbox)
    .where(and(mine, eq(inbox.placeDone, false)))
    .orderBy(sql`coalesce(${inbox.takenAt}::text, ${inbox.date}) nulls last`, inbox.createdAt)
    .limit(60);
  if (batch.length === 0) return { ok: true, placed: 0, left: 0 };
  if (!aiEnabled()) return { ok: false, error: "off" };

  const settingsRow = await getSettings(db);
  const mainLang = settingsRow?.defaultLang;
  const [known, suggested] = await Promise.all([
    knownPlaces(db),
    db
      .select({ name: inbox.place, names: sql<PlaceNames | null>`(array_agg(${inbox.placeNames}))[1]`, lat: sql<number | null>`avg(${inbox.lat})`, lng: sql<number | null>`avg(${inbox.lng})` })
      .from(inbox)
      .where(and(mine, isNotNull(inbox.place)))
      .groupBy(inbox.place)
      .limit(200),
  ]);
  const all: KnownPlace[] = [...known, ...suggested.filter((row): row is typeof row & { name: string } => !!row.name && !findPlace(row.name, known))];
  const clues: PlaceClue[] = byTime(
    batch.map((row) => ({
      id: row.id,
      when: row.takenAt ? row.takenAt.toISOString().slice(0, 16).replace("T", " ") : row.date,
      lat: row.lat,
      lng: row.lng,
      reprint: row.reprint,
      video: row.kind === "video",
      seen: row.seenPlace,
      looks: row.aiNote,
      words: row.words,
      chat: row.chatText,
      address: row.spot ? spotLabel(row.spot) : null,
    })),
  );
  try {
    const answer = await suggestPlaces(
      db,
      { lines: clues.map(clueLine), ids: clues.map((clue) => clue.id), known: all.map(knownLine) },
      { name: settingsRow?.name ?? "", born: settingsRow?.born ?? null, died: settingsRow?.died ?? null, people: [], places: [] },
      isLang(mainLang) ? mainLang : "en",
      viewer.id,
    );
    const byId = new Map(answer.map((item) => [item.id, item]));
    for (const row of batch) {
      const found = byId.get(row.id);
      // A known place keeps its own name and names, so the same place is never made twice.
      const same = found ? findPlace(found.name, all) : null;
      await db
        .update(inbox)
        .set({
          placeDone: true,
          place: found ? (same?.name ?? found.name) : null,
          placeNames: found ? (same?.names && Object.keys(same.names).length ? same.names : found.names) : null,
          placeBasis: found ? found.basis : null,
        })
        .where(and(eq(inbox.id, row.id), eq(inbox.placeDone, false)));
    }
  } catch (error) {
    return { ok: false, error: error instanceof AiError ? error.message : "failed" };
  }
  const left = await db.select({ n: sql<number>`count(*)::int` }).from(inbox).where(and(mine, eq(inbox.placeDone, false)));
  revalidatePath("/inbox");
  return { ok: true, placed: batch.length, left: left[0]?.n ?? 0 };
}

/** The place for photos of mine, set (or taken away) by me: it replaces the AI's suggestion. */
export async function placeInbox(ids: unknown, name: unknown, chosen: unknown = undefined): Promise<{ ok: true; count: number } | { ok: false }> {
  const viewer = await requireArchive();
  const parsedIds = z.array(z.string().regex(ID)).min(1).max(500).safeParse(ids);
  const parsedName = z.string().max(120).nullable().safeParse(name);
  // A real place chosen in the search: its exact spot comes along, and its town is the place.
  const parsedSpot = spotSchema.nullable().optional().safeParse(chosen);
  if (!parsedIds.success || !parsedName.success || !parsedSpot.success) return { ok: false };
  const spot = parsedSpot.data;
  const clean = (parsedName.data?.replace(/\s+/g, " ").trim() || spot?.city || spot?.name || null)?.slice(0, 120) ?? null;
  const db = await getDb();
  // The album's places first, then places already suggested for my photos: one place, one name.
  const suggested = clean
    ? await db
        .select({ name: inbox.place, names: inbox.placeNames })
        .from(inbox)
        .where(and(eq(inbox.ownerId, viewer.id), isNotNull(inbox.place)))
        .groupBy(inbox.place, inbox.placeNames)
        .limit(300)
    : [];
  const same = clean
    ? (findPlace(clean, await knownPlaces(db)) ?? findPlace(clean, suggested.filter((row): row is typeof row & { name: string } => !!row.name)))
    : null;
  const rows = await db
    .update(inbox)
    .set({
      place: same?.name ?? clean,
      placeNames: same?.names && Object.keys(same.names).length ? same.names : null,
      placeBasis: clean ? "person" : null,
      placeDone: true,
      // Chosen in the search: that spot. No place at all: no spot either. Typed only: the camera's spot stays.
      ...(spot ? { spot, spotDone: true } : clean === null ? { spot: null, spotDone: true } : {}),
    })
    .where(and(eq(inbox.ownerId, viewer.id), inArray(inbox.id, parsedIds.data)))
    .returning({ id: inbox.id });
  revalidatePath("/inbox");
  return { ok: true, count: rows.length };
}

/** The words under one of my waiting photos, saved as they are typed, so nothing is lost before publishing. */
export async function wordsInbox(id: unknown, words: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  const parsed = z.object({ id: z.string().regex(ID), words: z.string().max(4000) }).safeParse({ id, words });
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  await db.update(inbox).set({ words: parsed.data.words }).where(and(eq(inbox.ownerId, viewer.id), eq(inbox.id, parsed.data.id)));
  return { ok: true };
}

/** My ✓ or ✗ on waiting photos (null: back to as the AI left them), kept until they are published. */
export async function chooseInbox(ids: unknown, chosen: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  const parsedIds = z.array(z.string().regex(ID)).min(1).max(500).safeParse(ids);
  const parsedChoice = z.boolean().nullable().safeParse(chosen);
  if (!parsedIds.success || !parsedChoice.success) return { ok: false };
  const db = await getDb();
  await db.update(inbox).set({ chosen: parsedChoice.data }).where(and(eq(inbox.ownerId, viewer.id), inArray(inbox.id, parsedIds.data)));
  return { ok: true };
}

/** My waiting photos, newest import first, for the "To review" page. */
/** One import of a whole life fits on one screen (sorted, grouped and counted together). */
const INBOX_SCREEN = 2000;

export async function myInbox(limit = INBOX_SCREEN) {
  const viewer = await requireArchive();
  const db = await getDb();
  // Photos brought in together share their time: the file name, then the id, keep them in one order.
  return db
    .select()
    .from(inbox)
    .where(eq(inbox.ownerId, viewer.id))
    .orderBy(desc(inbox.createdAt), asc(inbox.fileName), asc(inbox.id))
    .limit(Math.min(INBOX_SCREEN, limit));
}

const edits = z.record(z.string().regex(ID), z.object({ words: z.string().max(4000).optional() }));

/**
 * Sets the date of waiting photos (one, or all those chosen): a day, a month, a year (maybe
 * "around"), or none. Kept at once, so it stays when the list is left and opened again.
 */
export async function dateInbox(ids: unknown, input: unknown): Promise<{ ok: true; count: number } | { ok: false }> {
  const viewer = await requireArchive();
  const parsedIds = z.array(z.string().regex(ID)).min(1).max(500).safeParse(ids);
  const parsed = z
    .object({ date: z.string().regex(/^\d{4}(-\d{2}(-\d{2})?)?$/).nullable(), approx: z.boolean() })
    .safeParse(input);
  if (!parsedIds.success || !parsed.success) return { ok: false };
  const { date } = parsed.data;
  const db = await getDb();
  const rows = await db
    .update(inbox)
    .set({ date, approx: date?.length === 4 ? parsed.data.approx : false, dateSource: date ? "person" : null, insideYear: null })
    .where(and(eq(inbox.ownerId, viewer.id), inArray(inbox.id, parsedIds.data)))
    .returning({ id: inbox.id });
  revalidatePath("/inbox");
  return { ok: true, count: rows.length };
}

/**
 * "It is not a photo of a photo": the camera's date (and place) are the memory's again. Without a
 * camera date the date stays as it is. The AI's other year is no longer asked about.
 */
export async function notReprint(id: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  const parsed = z.string().regex(ID).safeParse(id);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  const row = (await db.select().from(inbox).where(and(eq(inbox.ownerId, viewer.id), eq(inbox.id, parsed.data))).limit(1))[0];
  if (!row) return { ok: false };
  const camera = row.takenAt ? cameraDay(row.takenAt) : null;
  await db
    .update(inbox)
    .set({ reprint: false, insideYear: null, ...(camera ? { date: camera, approx: false, dateSource: "camera" } : {}) })
    .where(eq(inbox.id, row.id));
  revalidatePath("/inbox");
  return { ok: true };
}

/**
 * Marks waiting photos as old photos brought in again (a print photographed, scanned or cleaned up),
 * by hand and many at once, when the AI didn't see it: the family can then be asked which year they
 * are (/years). A photo with a camera date stays on that day (lib/import/sorted-date.ts).
 */
export async function markOld(ids: unknown): Promise<{ ok: true; count: number } | { ok: false }> {
  const viewer = await requireArchive();
  const parsed = z.array(z.string().regex(ID)).min(1).max(500).safeParse(ids);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  const rows = await db
    .update(inbox)
    .set({ reprint: true })
    .where(and(eq(inbox.ownerId, viewer.id), inArray(inbox.id, parsed.data), eq(inbox.kind, "photo")))
    .returning({ id: inbox.id });
  revalidatePath("/inbox");
  return { ok: true, count: rows.length };
}

/**
 * A photo of a photo goes to the year the AI gave the picture inside ("around" it), as the person
 * chose under "look first": the day it was photographed is then no longer its date.
 */
export async function moveToInsideYear(id: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  const parsed = z.string().regex(ID).safeParse(id);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  const row = (await db.select().from(inbox).where(and(eq(inbox.ownerId, viewer.id), eq(inbox.id, parsed.data))).limit(1))[0];
  if (!row?.insideYear) return { ok: false };
  await db
    .update(inbox)
    .set({ date: String(row.insideYear), approx: true, dateSource: "person", insideYear: null })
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
  const viewer = await requireArchive();
  const parsedIds = z.array(z.string().regex(ID)).min(1).max(500).safeParse(ids);
  const parsedEdits = edits.safeParse(changes);
  if (!parsedIds.success || !parsedEdits.success) return { ok: false };
  const db = await getDb();
  const rows = await db.select().from(inbox).where(and(eq(inbox.ownerId, viewer.id), inArray(inbox.id, parsedIds.data)));
  // A suggested place becomes a place: the one the album has by that name, or a new one there.
  const known = await knownPlaces(db);
  let madePlace = false;
  const placeFor = async (row: (typeof rows)[number]): Promise<string | null> => {
    if (row.placeId) return row.placeId;
    const name = row.place?.trim();
    if (!name) return null;
    const same = findPlace(name, known);
    if (same) return same.id;
    const id = newId();
    const names = row.placeNames ?? {};
    const lat = row.reprint ? null : row.lat;
    const lng = row.reprint ? null : row.lng;
    await db.insert(places).values({ id, name: name.slice(0, 120), names, lat, lng, createdBy: viewer.id });
    known.push({ id, name, names, lat, lng });
    if (Object.keys(names).length < 3) madePlace = true;
    return id;
  };
  for (const row of rows) {
    const change = parsedEdits.data[row.id] ?? {};
    const placeId = await placeFor(row);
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
      // A photo of a photo: where it was photographed again is not the memory's; its camera time
      // stays while its date is still that day.
      takenAt: row.reprint && row.dateSource !== "camera" ? null : row.takenAt,
      lat: row.reprint ? null : row.lat,
      lng: row.reprint ? null : row.lng,
      fullPath: row.fullPath,
      thumbPath: row.thumbPath,
      bestPath: row.bestPath,
      clipPath: row.clipPath,
      width: row.width,
      height: row.height,
      bytes: row.bytes,
      tags: row.tags,
      aiNote: row.aiNote,
      phash: row.phash,
      placeId,
      spot: row.spot,
      authorId: viewer.id,
      // An old photo (a print photographed, scanned or cleaned up) keeps that mark, and the AI's year
      // for it: beside its camera day, or as its date when it came without one. Until someone in the
      // family gives its year, the family can be asked which year it is (/years, lib/years.ts).
      reprint: row.reprint,
      insideYear: keptInsideYear(row, date.year),
    });
    // People chosen when bringing them in (a shared album), if they are still here.
    const personIds = row.personIds.length
      ? (await db.select({ id: people.id }).from(people).where(inArray(people.id, row.personIds))).map((person) => person.id)
      : [];
    if (personIds.length) await db.insert(memoryPeople).values(personIds.map((personId) => ({ memoryId: row.id, personId })));
    await db.delete(inbox).where(eq(inbox.id, row.id));
  }
  translateLater(rows.flatMap((row) => memoryRefs(row.id)), viewer.id);
  spotsLater(rows.filter((row) => !row.spot && !row.reprint).map((row) => row.id));
  // A new place without its names in every language gets them in the background.
  if (madePlace) namesLater(viewer.id);
  if (rows.length) alertLater();
  revalidatePath("/", "layout");
  return { ok: true, count: rows.length };
}

/** Keeps waiting photos aside (or brings them back to the list): they stay unpublished, only for me. */
export async function holdInbox(ids: unknown, held: boolean): Promise<{ ok: true; count: number } | { ok: false }> {
  const viewer = await requireArchive();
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
  const viewer = await requireArchive();
  const parsed = z.array(z.string().regex(ID)).min(1).max(500).safeParse(ids);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  const rows = await db
    .select({ id: inbox.id, fullPath: inbox.fullPath, thumbPath: inbox.thumbPath, bestPath: inbox.bestPath, clipPath: inbox.clipPath, videoPath: inbox.videoPath })
    .from(inbox)
    .where(and(eq(inbox.ownerId, viewer.id), inArray(inbox.id, parsed.data)));
  if (rows.length === 0) return { ok: true, count: 0 };
  await deleteMedia(rows.flatMap((row) => [row.fullPath, row.thumbPath, row.bestPath, row.clipPath, row.videoPath]));
  await db.delete(inbox).where(inArray(inbox.id, rows.map((row) => row.id)));
  revalidatePath("/inbox");
  return { ok: true, count: rows.length };
}
