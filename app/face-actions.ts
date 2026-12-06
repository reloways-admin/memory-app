"use server";

import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, ne, notInArray, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isAdmin, requireAdmin } from "@/lib/auth";
import { getDb, type Db } from "@/lib/db/client";
import { faceScans, faces, facesNot, members, memories, memoryPeople, people, settings } from "@/lib/db/schema";
import { AUTO_AFTER, FACES_TO_LEARN, MIN_FACE_SCORE, nearestFaces, sureFaces, validBox, validPattern, type FaceBox } from "@/lib/faces";
import { reachOf, requireArchive, visibleWhere } from "@/lib/calm-access";
import { newId } from "@/lib/ids";
import { getSettings, SHOWN } from "@/lib/memories";
import { deleteTrials, forgetTrialFacesOf } from "@/lib/face-trial";
import { mediaUrl } from "@/lib/page";

/**
 * Finding people in the photos by their faces (lib/faces.ts, components/faces/FaceFinder.tsx).
 * Members only, and only while an admin has faces turned on. The browser sends where the faces
 * are and their patterns; a member's yes names a face and puts that person in the photo's
 * "Who's in it", a no is remembered so that face isn't suggested for them again. An admin may let the
 * site mark the faces it is sure of (lib/faces.ts: sureFaces); those wait to be checked, and any face
 * on a photo can be put right (fixFace).
 */

const ID = /^[a-z0-9]{8,20}$/;

async function facesAllowed(db: Db): Promise<boolean> {
  return !!(await getSettings(db))?.facesOn;
}

async function findable(db: Db, personId: string): Promise<boolean> {
  const row = (await db.select({ out: people.faceOptOut }).from(people).where(eq(people.id, personId)).limit(1))[0];
  return !!row && !row.out;
}

const isPhoto = and(eq(memories.kind, "photo"), isNotNull(memories.fullPath));

/** Clear enough to ask about or mark by itself (lib/faces.ts: MIN_FACE_SCORE): not a tree, a dog or a shadow. */
const CLEAR = or(isNull(faces.score), gte(faces.score, MIN_FACE_SCORE));

/** How far the looking has come: photos looked at, of all photos. */
export async function scanProgress(): Promise<{ ok: boolean; done: number; total: number }> {
  await requireArchive();
  const db = await getDb();
  if (!(await facesAllowed(db))) return { ok: false, done: 0, total: 0 };
  const [total] = await db.select({ n: count() }).from(memories).where(isPhoto);
  const [done] = await db.select({ n: count() }).from(faceScans).innerJoin(memories, eq(memories.id, faceScans.memoryId)).where(isPhoto);
  return { ok: true, done: Number(done?.n ?? 0), total: Number(total?.n ?? 0) };
}

/** The next photos nobody has looked at for faces yet. */
export async function photosToScan(limit: unknown = 12): Promise<{ ok: boolean; items: { id: string; src: string }[] }> {
  const viewer = await requireArchive();
  const db = await getDb();
  if (!(await facesAllowed(db))) return { ok: false, items: [] };
  const n = Math.min(40, Math.max(1, Math.floor(Number(limit) || 12)));
  // Looked at in the browser of whoever opens a faces page: only photos they may see (a photo hidden
  // from the family is looked at when its sharer or an admin comes by).
  const seen = visibleWhere(await reachOf(db, await getSettings(db), viewer));
  const rows = await db
    .select({ id: memories.id, full: memories.fullPath })
    .from(memories)
    .leftJoin(faceScans, eq(faceScans.memoryId, memories.id))
    .where(and(isPhoto, isNull(faceScans.memoryId), seen))
    .orderBy(asc(memories.id))
    .limit(n);
  return { ok: true, items: rows.flatMap((row) => (mediaUrl(row.full) ? [{ id: row.id, src: mediaUrl(row.full)! }] : [])) };
}

const scanned = z
  .array(
    z.object({
      memoryId: z.string().regex(ID),
      faces: z.array(z.object({ box: z.unknown(), pattern: z.unknown(), score: z.number().min(0).max(1) })).max(40),
    }),
  )
  .min(1)
  .max(40);

/** What the browser found on some photos; each photo is kept as looked at, also with no faces. */
export async function saveScans(input: unknown): Promise<{ ok: boolean; faces: number }> {
  const viewer = await requireArchive();
  const parsed = scanned.safeParse(input);
  if (!parsed.success) return { ok: false, faces: 0 };
  const db = await getDb();
  if (!(await facesAllowed(db))) return { ok: false, faces: 0 };
  const ids = parsed.data.map((photo) => photo.memoryId);
  // Only photos they may see (photosToScan gives no others).
  const seen = visibleWhere(await reachOf(db, await getSettings(db), viewer));
  const here = new Set((await db.select({ id: memories.id }).from(memories).where(and(isPhoto, inArray(memories.id, ids), seen))).map((row) => row.id));
  let saved = 0;
  for (const photo of parsed.data) {
    if (!here.has(photo.memoryId)) continue;
    const good = photo.faces.filter((face) => validBox(face.box) && validPattern(face.pattern));
    // Looked at once: a second look at the same photo (two windows open) adds nothing.
    const first = await db.insert(faceScans).values({ memoryId: photo.memoryId, faces: good.length }).onConflictDoNothing().returning({ id: faceScans.memoryId });
    if (!first.length || !good.length) continue;
    await db.insert(faces).values(good.map((face) => ({ id: newId(), memoryId: photo.memoryId, box: face.box as FaceBox, pattern: face.pattern as number[], score: face.score })));
    saved += good.length;
  }
  return { ok: true, faces: saved };
}

export type FacePhoto = { id: string; src: string; width: number; height: number; faces: { id: string; box: FaceBox; personId: string | null; name: string | null }[] };

/**
 * Photos to show someone's face on (the first step): those with them already in "Who's in it"
 * first, then photos with few faces (easier to tell), a page at a time.
 */
export async function photosWithFaces(personId: unknown, page: unknown = 0): Promise<{ ok: boolean; items: FacePhoto[] }> {
  await requireArchive();
  const parsed = z.object({ personId: z.string().regex(ID), page: z.number().int().min(0).max(1000) }).safeParse({ personId, page: Number(page) || 0 });
  if (!parsed.success) return { ok: false, items: [] };
  const db = await getDb();
  if (!(await facesAllowed(db))) return { ok: false, items: [] };
  const theirs = db.select({ id: faces.memoryId }).from(faces).where(eq(faces.personId, parsed.data.personId));
  const counted = await db
    .select({ id: faces.memoryId, n: count(), tagged: sql<number>`max(case when ${memoryPeople.personId} is not null then 1 else 0 end)` })
    .from(faces)
    .leftJoin(memoryPeople, and(eq(memoryPeople.memoryId, faces.memoryId), eq(memoryPeople.personId, parsed.data.personId)))
    .where(notInArray(faces.memoryId, theirs))
    .groupBy(faces.memoryId)
    // Only photos with a clear face nobody's named yet: one where every face is someone else's (or
    // a tree or a dog the finder was unsure of) has nothing to tap.
    .having(sql`sum(case when ${faces.personId} is null and (${faces.score} is null or ${faces.score} >= ${MIN_FACE_SCORE}) then 1 else 0 end) > 0`)
    .orderBy(desc(sql`max(case when ${memoryPeople.personId} is not null then 1 else 0 end)`), asc(count()), asc(faces.memoryId))
    .limit(8)
    .offset(parsed.data.page * 8);
  if (!counted.length) return { ok: true, items: [] };
  const ids = counted.map((row) => row.id);
  const [photos, found] = await Promise.all([
    db.select({ id: memories.id, full: memories.fullPath, width: memories.width, height: memories.height }).from(memories).where(and(SHOWN, inArray(memories.id, ids))),
    db
      .select({ id: faces.id, memoryId: faces.memoryId, box: faces.box, personId: faces.personId, name: people.name })
      .from(faces)
      .leftJoin(people, eq(people.id, faces.personId))
      .where(and(inArray(faces.memoryId, ids), or(isNotNull(faces.personId), CLEAR))),
  ]);
  const byId = new Map(photos.map((photo) => [photo.id, photo]));
  const items = ids.flatMap((id) => {
    const photo = byId.get(id);
    const src = mediaUrl(photo?.full);
    if (!photo || !src) return [];
    return [{ id, src, width: photo.width ?? 1200, height: photo.height ?? 900, faces: found.filter((face) => face.memoryId === id).map(({ id: faceId, box, personId: who, name }) => ({ id: faceId, box, personId: who, name })) }];
  });
  return { ok: true, items };
}

async function named(db: Db, personId: string): Promise<number> {
  const [row] = await db.select({ n: count() }).from(faces).where(eq(faces.personId, personId));
  return Number(row?.n ?? 0);
}

/** "This face is them": names the face and puts them in that photo's "Who's in it". */
export async function nameFace(faceId: unknown, personId: unknown): Promise<{ ok: boolean; named: number }> {
  const viewer = await requireArchive();
  const parsed = z.object({ faceId: z.string().regex(ID), personId: z.string().regex(ID) }).safeParse({ faceId, personId });
  if (!parsed.success) return { ok: false, named: 0 };
  const db = await getDb();
  if (!(await facesAllowed(db)) || !(await findable(db, parsed.data.personId))) return { ok: false, named: 0 };
  // Only a face on a photo they may see.
  const seen = visibleWhere(await reachOf(db, await getSettings(db), viewer));
  const face = (await db.select({ memoryId: faces.memoryId }).from(faces).innerJoin(memories, eq(memories.id, faces.memoryId)).where(and(eq(faces.id, parsed.data.faceId), seen)).limit(1))[0];
  if (!face) return { ok: false, named: 0 };
  await nameIt(db, { id: parsed.data.faceId, memoryId: face.memoryId }, parsed.data.personId, viewer.id);
  revalidatePath(`/people/${parsed.data.personId}`);
  return { ok: true, named: await named(db, parsed.data.personId) };
}

/**
 * Takes a name back from a face (a wrong tap). The person leaves the photo's "Who's in it" too when
 * this face put them there and no other face there is theirs.
 */
export async function unnameFace(faceId: unknown): Promise<{ ok: boolean }> {
  await requireArchive();
  const parsed = z.string().regex(ID).safeParse(faceId);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  const face = (await db.select({ id: faces.id, memoryId: faces.memoryId, personId: faces.personId, addedWho: faces.addedWho }).from(faces).where(eq(faces.id, parsed.data)).limit(1))[0];
  if (face?.personId) await takeBack(db, face, face.personId, false);
  return { ok: true };
}

/** Names a face for someone, and puts them in the photo's "Who's in it" (noting whether it did). */
async function nameIt(db: Db, face: { id: string; memoryId: string }, personId: string, by: string, auto = false): Promise<void> {
  const added = await db.insert(memoryPeople).values({ memoryId: face.memoryId, personId }).onConflictDoNothing().returning({ id: memoryPeople.memoryId });
  await db.update(faces).set({ personId, namedBy: by, auto, addedWho: added.length > 0 }).where(eq(faces.id, face.id));
  await db.delete(facesNot).where(and(eq(facesNot.faceId, face.id), eq(facesNot.personId, personId)));
}

/**
 * A face is not someone after all: its name is taken back (and, with `remember`, it isn't suggested
 * for them again). They leave the photo's "Who's in it" unless they were there before this face was
 * named (addedWho false) or another face there is theirs.
 */
async function takeBack(db: Db, face: { id: string; memoryId: string; addedWho: boolean | null }, personId: string, remember: boolean): Promise<void> {
  await db.update(faces).set({ personId: null, namedBy: null, auto: false, addedWho: null }).where(and(eq(faces.id, face.id), eq(faces.personId, personId)));
  if (remember) await db.insert(facesNot).values({ faceId: face.id, personId }).onConflictDoNothing();
  if (face.addedWho === false) return;
  const still = await db.select({ id: faces.id }).from(faces).where(and(eq(faces.memoryId, face.memoryId), eq(faces.personId, personId))).limit(1);
  if (!still.length) await db.delete(memoryPeople).where(and(eq(memoryPeople.memoryId, face.memoryId), eq(memoryPeople.personId, personId)));
}

/** The faces named by hand (or checked) for anyone but them: a face nearer to one of those is more likely that person's. */
async function othersByHand(db: Db, personId: string): Promise<number[][]> {
  const rows = await db.select({ pattern: faces.pattern }).from(faces).where(and(isNotNull(faces.personId), ne(faces.personId, personId), eq(faces.auto, false))).limit(3000);
  return rows.map((row) => row.pattern);
}

/** The faces named for someone by hand (or checked after the site named them): what the site compares with. */
async function byHand(db: Db, personId: string, limit: number): Promise<number[][]> {
  const rows = await db.select({ pattern: faces.pattern }).from(faces).where(and(eq(faces.personId, personId), eq(faces.auto, false))).orderBy(desc(faces.createdAt)).limit(limit);
  return rows.map((row) => row.pattern);
}

export type FaceSuggestion = { faceId: string; memoryId: string; src: string; width: number; height: number; box: FaceBox; day: string | null };

/** Faces that may be them: nearest first, none named already, none they were said not to be. */
export async function faceSuggestions(personId: unknown, limit: unknown = 24): Promise<{ ok: boolean; named: number; items: FaceSuggestion[]; left: number }> {
  await requireArchive();
  const parsed = z.object({ personId: z.string().regex(ID), limit: z.number().int().min(1).max(60) }).safeParse({ personId, limit: Number(limit) || 24 });
  if (!parsed.success) return { ok: false, named: 0, items: [], left: 0 };
  const db = await getDb();
  if (!(await facesAllowed(db)) || !(await findable(db, parsed.data.personId))) return { ok: false, named: 0, items: [], left: 0 };
  // Only the faces named by hand: what the site marked by itself waits to be checked first.
  const theirs = await byHand(db, parsed.data.personId, 80);
  if (theirs.length < FACES_TO_LEARN) return { ok: true, named: await named(db, parsed.data.personId), items: [], left: 0 };
  const notThem = db.select({ id: facesNot.faceId }).from(facesNot).where(eq(facesNot.personId, parsed.data.personId));
  // Clear faces on shown photos only, so the count of questions left is what can be asked.
  const [open, others] = await Promise.all([
    db
      .select({ id: faces.id, memoryId: faces.memoryId, box: faces.box, pattern: faces.pattern })
      .from(faces)
      .innerJoin(memories, eq(memories.id, faces.memoryId))
      .where(and(isNull(faces.personId), notInArray(faces.id, notThem), SHOWN, CLEAR)),
    othersByHand(db, parsed.data.personId),
  ]);
  // Every face near enough to ask about and not nearer someone else (the questions left in all);
  // this batch is the nearest of them.
  const all = nearestFaces(theirs, open, open.length, undefined, others);
  const near = all.slice(0, parsed.data.limit);
  if (!near.length) return { ok: true, named: await named(db, parsed.data.personId), items: [], left: 0 };
  const photos = await db
    .select({ id: memories.id, full: memories.fullPath, width: memories.width, height: memories.height, year: memories.year, month: memories.month, day: memories.day })
    .from(memories)
    .where(and(SHOWN, inArray(memories.id, [...new Set(near.map((face) => face.memoryId))])));
  const byId = new Map(photos.map((photo) => [photo.id, photo]));
  const pad = (n: number | null) => String(n ?? 1).padStart(2, "0");
  const items = near.flatMap((face) => {
    const photo = byId.get(face.memoryId);
    const src = mediaUrl(photo?.full);
    if (!photo || !src) return [];
    return [{ faceId: face.id, memoryId: face.memoryId, src, width: photo.width ?? 1200, height: photo.height ?? 900, box: face.box, day: photo.year ? `${photo.year}-${pad(photo.month)}-${pad(photo.day)}` : null }];
  });
  return { ok: true, named: await named(db, parsed.data.personId), items, left: all.length };
}

/** The yes and no answers to a batch of suggestions; what was left open stays a question. */
export async function answerFaces(personId: unknown, yes: unknown, no: unknown): Promise<{ ok: boolean; named: number }> {
  const viewer = await requireArchive();
  const parsed = z
    .object({ personId: z.string().regex(ID), yes: z.array(z.string().regex(ID)).max(60), no: z.array(z.string().regex(ID)).max(60) })
    .safeParse({ personId, yes, no });
  if (!parsed.success) return { ok: false, named: 0 };
  const db = await getDb();
  if (!(await facesAllowed(db)) || !(await findable(db, parsed.data.personId))) return { ok: false, named: 0 };
  const { personId: who } = parsed.data;
  const yesIds = parsed.data.yes;
  const noIds = parsed.data.no.filter((id) => !yesIds.includes(id));
  if (yesIds.length) {
    const open = await db
      .select({ id: faces.id, memoryId: faces.memoryId })
      .from(faces)
      .innerJoin(memories, eq(memories.id, faces.memoryId))
      .where(and(inArray(faces.id, yesIds), isNull(faces.personId), visibleWhere(await reachOf(db, await getSettings(db), viewer))));
    for (const face of open) await nameIt(db, face, who, viewer.id);
  }
  if (noIds.length) {
    const here = (await db.select({ id: faces.id }).from(faces).where(inArray(faces.id, noIds))).map((row) => row.id);
    if (here.length) await db.insert(facesNot).values(here.map((faceId) => ({ faceId, personId: who }))).onConflictDoNothing();
  }
  revalidatePath(`/people/${who}`);
  revalidatePath("/people");
  return { ok: true, named: await named(db, who) };
}

/** Faces on or off for the whole place; off deletes every face pattern and every answer (the trial's too, lib/face-trial.ts). */
export async function setFacesOn(on: unknown): Promise<{ ok: boolean }> {
  await requireAdmin();
  if (typeof on !== "boolean") return { ok: false };
  const db = await getDb();
  if (!on) {
    await db.delete(facesNot);
    await db.delete(faces);
    await db.delete(faceScans);
    await deleteTrials(db);
  }
  await db.update(settings).set({ facesOn: on, updatedAt: new Date() }).where(eq(settings.id, 1));
  revalidatePath("/", "layout");
  return { ok: true };
}

/**
 * "Don't find me": they themselves (their own card) or an admin. Their face is left out from
 * now on, and the faces already named as them are deleted with what was learned from them.
 * "Who's in it" stays, since people said so.
 */
export async function setFaceOptOut(personId: unknown, out: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  const parsed = z.object({ personId: z.string().regex(ID), out: z.boolean() }).safeParse({ personId, out });
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  const own = (await db.select({ personId: members.personId }).from(members).where(eq(members.id, viewer.id)).limit(1))[0]?.personId === parsed.data.personId;
  if (!own && !isAdmin(viewer)) return { ok: false };
  await db.update(people).set({ faceOptOut: parsed.data.out }).where(eq(people.id, parsed.data.personId));
  if (parsed.data.out) {
    // The second model's faces at the same spots go first, while their named faces still show where.
    await forgetTrialFacesOf(db, parsed.data.personId);
    await db.delete(faces).where(eq(faces.personId, parsed.data.personId));
    await db.delete(facesNot).where(eq(facesNot.personId, parsed.data.personId));
  }
  revalidatePath(`/people/${parsed.data.personId}`);
  return { ok: true };
}

/** The faces sure enough to mark for someone without asking (lib/faces.ts: sureFaces), the nearest first. */
async function sureFor(db: Db, personId: string): Promise<{ hand: number; sure: { id: string; memoryId: string }[] }> {
  const own = await byHand(db, personId, 300);
  if (own.length < AUTO_AFTER) return { hand: own.length, sure: [] };
  const notThem = db.select({ id: facesNot.faceId }).from(facesNot).where(eq(facesNot.personId, personId));
  const [others, open, theirs] = await Promise.all([
    othersByHand(db, personId),
    db
      .select({ id: faces.id, memoryId: faces.memoryId, pattern: faces.pattern })
      .from(faces)
      .innerJoin(memories, eq(memories.id, faces.memoryId))
      .where(and(isNull(faces.personId), notInArray(faces.id, notThem), SHOWN, CLEAR)),
    db.select({ id: faces.memoryId }).from(faces).where(eq(faces.personId, personId)),
  ]);
  const sure = sureFaces(own, others, open, new Set(theirs.map((row) => row.id)));
  return { hand: own.length, sure: sure.map(({ id, memoryId }) => ({ id, memoryId })) };
}

async function uncheckedCount(db: Db, personId: string): Promise<number> {
  const [row] = await db.select({ n: count() }).from(faces).where(and(eq(faces.personId, personId), eq(faces.auto, true)));
  return Number(row?.n ?? 0);
}

/**
 * For an admin, before marking without asking: how many faces were named by hand, how many more the
 * site is sure of, and how many it marked that nobody checked yet.
 */
export async function autoFaces(personId: unknown): Promise<{ ok: boolean; hand: number; need: number; sure: number; unchecked: number }> {
  const empty = { ok: false, hand: 0, need: AUTO_AFTER, sure: 0, unchecked: 0 };
  const viewer = await requireArchive();
  if (!isAdmin(viewer)) return empty;
  const parsed = z.string().regex(ID).safeParse(personId);
  if (!parsed.success) return empty;
  const db = await getDb();
  if (!(await facesAllowed(db)) || !(await findable(db, parsed.data))) return empty;
  const [{ hand, sure }, unchecked] = await Promise.all([sureFor(db, parsed.data), uncheckedCount(db, parsed.data)]);
  return { ok: true, hand, need: AUTO_AFTER, sure: sure.length, unchecked };
}

/**
 * An admin's "mark them": every face the site is sure of is named for them, put in its photo's
 * "Who's in it", and kept as not checked yet (autoNamed / checkAuto), so it can be gone through.
 */
export async function autoNameFaces(personId: unknown): Promise<{ ok: boolean; marked: number; named: number; unchecked: number }> {
  const viewer = await requireAdmin();
  const parsed = z.string().regex(ID).safeParse(personId);
  if (!parsed.success) return { ok: false, marked: 0, named: 0, unchecked: 0 };
  const db = await getDb();
  if (!(await facesAllowed(db)) || !(await findable(db, parsed.data))) return { ok: false, marked: 0, named: 0, unchecked: 0 };
  const who = parsed.data;
  const { sure } = await sureFor(db, who);
  let marked = 0;
  for (let at = 0; at < sure.length; at += 400) {
    const part = sure.slice(at, at + 400);
    const memoryIds = [...new Set(part.map((face) => face.memoryId))];
    const there = new Set((await db.select({ id: memoryPeople.memoryId }).from(memoryPeople).where(and(eq(memoryPeople.personId, who), inArray(memoryPeople.memoryId, memoryIds)))).map((row) => row.id));
    const adds = part.filter((face) => !there.has(face.memoryId));
    const had = part.filter((face) => there.has(face.memoryId));
    if (adds.length) await db.insert(memoryPeople).values([...new Set(adds.map((face) => face.memoryId))].map((memoryId) => ({ memoryId, personId: who }))).onConflictDoNothing();
    for (const [group, addedWho] of [[adds, true], [had, false]] as const) {
      if (!group.length) continue;
      const rows = await db
        .update(faces)
        .set({ personId: who, namedBy: viewer.id, auto: true, addedWho })
        .where(and(inArray(faces.id, group.map((face) => face.id)), isNull(faces.personId)))
        .returning({ id: faces.id });
      marked += rows.length;
    }
  }
  revalidatePath(`/people/${who}`);
  revalidatePath("/people");
  return { ok: true, marked, named: await named(db, who), unchecked: await uncheckedCount(db, who) };
}

/** The faces the site marked for someone that nobody checked yet, a page at a time (admins). */
export async function autoNamed(personId: unknown, limit: unknown = 48): Promise<{ ok: boolean; items: FaceSuggestion[]; left: number }> {
  const viewer = await requireArchive();
  if (!isAdmin(viewer)) return { ok: false, items: [], left: 0 };
  const parsed = z.object({ personId: z.string().regex(ID), limit: z.number().int().min(1).max(96) }).safeParse({ personId, limit: Number(limit) || 48 });
  if (!parsed.success) return { ok: false, items: [], left: 0 };
  const db = await getDb();
  const rows = await db
    .select({ faceId: faces.id, memoryId: faces.memoryId, box: faces.box, full: memories.fullPath, width: memories.width, height: memories.height, year: memories.year, month: memories.month, day: memories.day })
    .from(faces)
    .innerJoin(memories, eq(memories.id, faces.memoryId))
    .where(and(eq(faces.personId, parsed.data.personId), eq(faces.auto, true), SHOWN))
    .orderBy(asc(faces.id))
    .limit(parsed.data.limit);
  const pad = (n: number | null) => String(n ?? 1).padStart(2, "0");
  const items = rows.flatMap((row) => {
    const src = mediaUrl(row.full);
    if (!src) return [];
    return [{ faceId: row.faceId, memoryId: row.memoryId, src, width: row.width ?? 1200, height: row.height ?? 900, box: row.box, day: row.year ? `${row.year}-${pad(row.month)}-${pad(row.day)}` : null }];
  });
  return { ok: true, items, left: await uncheckedCount(db, parsed.data.personId) };
}

/**
 * Checking what the site marked: the faces said not to be them are taken back (and not suggested
 * again); the rest stay theirs, now as checked, and from then on the site compares with them too.
 */
export async function checkAuto(personId: unknown, right: unknown, wrong: unknown): Promise<{ ok: boolean; named: number; left: number }> {
  await requireAdmin();
  const parsed = z
    .object({ personId: z.string().regex(ID), right: z.array(z.string().regex(ID)).max(96), wrong: z.array(z.string().regex(ID)).max(96) })
    .safeParse({ personId, right, wrong });
  if (!parsed.success) return { ok: false, named: 0, left: 0 };
  const db = await getDb();
  const { personId: who } = parsed.data;
  const wrongIds = parsed.data.wrong;
  const rightIds = parsed.data.right.filter((id) => !wrongIds.includes(id));
  if (rightIds.length) await db.update(faces).set({ auto: false }).where(and(inArray(faces.id, rightIds), eq(faces.personId, who)));
  if (wrongIds.length) {
    const rows = await db.select({ id: faces.id, memoryId: faces.memoryId, addedWho: faces.addedWho }).from(faces).where(and(inArray(faces.id, wrongIds), eq(faces.personId, who)));
    for (const face of rows) await takeBack(db, face, who, true);
  }
  revalidatePath(`/people/${who}`);
  revalidatePath("/people");
  return { ok: true, named: await named(db, who), left: await uncheckedCount(db, who) };
}

/**
 * Putting one face on a photo right (app/m/[id]/faces): it is someone else (`to`), or not the one it
 * was named for (`to` null). Anyone in the family who sees the whole place; the old name isn't
 * suggested for that face again.
 */
export async function fixFace(faceId: unknown, to: unknown): Promise<{ ok: boolean }> {
  const viewer = await requireArchive();
  const parsed = z.object({ faceId: z.string().regex(ID), to: z.string().regex(ID).nullable() }).safeParse({ faceId, to: to ?? null });
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  const place = await getSettings(db);
  if (!place?.facesOn) return { ok: false };
  const face = (
    await db
      .select({ id: faces.id, memoryId: faces.memoryId, personId: faces.personId, addedWho: faces.addedWho })
      .from(faces)
      .innerJoin(memories, eq(memories.id, faces.memoryId))
      .where(and(eq(faces.id, parsed.data.faceId), SHOWN))
      .limit(1)
  )[0];
  if (!face) return { ok: false };
  const target = parsed.data.to;
  if (face.personId === target) return { ok: true };
  if (target && !(await findable(db, target))) return { ok: false };
  const was = face.personId;
  if (was) await takeBack(db, face, was, true);
  if (target) await nameIt(db, face, target, viewer.id);
  revalidatePath(`/m/${face.memoryId}`);
  for (const id of [was, target]) if (id) revalidatePath(`/people/${id}`);
  return { ok: true };
}
