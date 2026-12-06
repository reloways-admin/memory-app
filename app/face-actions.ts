"use server";

import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, ne, notInArray, or, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isAdmin, requireAdmin } from "@/lib/auth";
import { getDb, type Db } from "@/lib/db/client";
import { faces, facesNot, members, memories, memoryPeople, people, settings } from "@/lib/db/schema";
import { AUTO_AFTER, FACES_TO_LEARN, KNOWN_EACH, MIN_FACE_SCORE, nearestFaces, sureFaces, type FaceBox } from "@/lib/faces";
import { reachOf, requireArchive, visibleWhere } from "@/lib/calm-access";
import { getSettings, SHOWN } from "@/lib/memories";
import { decodePattern } from "@/lib/face-model";
import { deleteAllFaces, faceProgress, forgetFacesOf } from "@/lib/face-job";
import { backOnPhoto, followFaces, keptOnPhoto, photosNotFound, putBack, siteBack, takeOff } from "@/lib/face-fix";
import { groupList, groupSample, nameGroupFaces } from "@/lib/face-sweep";
import { mediaUrl } from "@/lib/page";

/**
 * Finding people in the photos by their faces (lib/faces.ts, components/faces/FaceFinder.tsx).
 * Members only, and only while an admin has faces turned on. The faces are found on this site's
 * server (lib/face-job.ts, lib/face-look.ts); a member's yes names a face and puts that person in the
 * photo's "Who's in it", a no is remembered so that face isn't suggested for them again. An admin may
 * let the site mark the faces it is sure of (lib/faces.ts: sureFaces); those wait to be checked, and
 * any face on a photo can be put right (fixFace).
 */

const ID = /^[a-z0-9]{8,20}$/;

async function facesAllowed(db: Db): Promise<boolean> {
  return !!(await getSettings(db))?.facesOn;
}

async function findable(db: Db, personId: string): Promise<boolean> {
  const row = (await db.select({ out: people.faceOptOut }).from(people).where(eq(people.id, personId)).limit(1))[0];
  return !!row && !row.out;
}

/** Clear enough to ask about or mark by itself (lib/faces.ts: MIN_FACE_SCORE): not a tree, a dog or a shadow. */
const CLEAR = or(isNull(faces.score), gte(faces.score, MIN_FACE_SCORE));

/** How far the looking has come: photos looked at (by the scheduled job or while being added), of all photos. */
export async function scanProgress(): Promise<{ ok: boolean; done: number; total: number }> {
  await requireArchive();
  const db = await getDb();
  if (!(await facesAllowed(db))) return { ok: false, done: 0, total: 0 };
  const progress = await faceProgress(db);
  return { ok: true, done: progress.looked, total: progress.photos };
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
  await followFaces(db, face.memoryId);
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
  await db.update(faces).set({ personId, namedBy: by, auto, addedWho: added.length > 0, ignored: false }).where(eq(faces.id, face.id));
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
  // A face there waits for a name again: whoever the site took off that photo by itself may be it, and comes back.
  await siteBack(db, face.memoryId);
  if (face.addedWho === false) return;
  const still = await db.select({ id: faces.id }).from(faces).where(and(eq(faces.memoryId, face.memoryId), eq(faces.personId, personId))).limit(1);
  if (!still.length) await db.delete(memoryPeople).where(and(eq(memoryPeople.memoryId, face.memoryId), eq(memoryPeople.personId, personId)));
}

/** Patterns as kept, back to numbers (faces kept without one are left out). */
function patternsOf<T extends { pattern: string | null }>(rows: T[]): (Omit<T, "pattern"> & { pattern: Float32Array })[] {
  return rows.flatMap((row) => {
    const pattern = row.pattern ? decodePattern(row.pattern) : null;
    return pattern?.length ? [{ ...row, pattern }] : [];
  });
}

/** The faces named by hand (or checked) for anyone but them: a face nearer to one of those is more likely that person's. */
async function othersByHand(db: Db, personId: string): Promise<Float32Array[]> {
  const rows = await db
    .select({ pattern: faces.pattern })
    .from(faces)
    .where(and(isNotNull(faces.personId), ne(faces.personId, personId), eq(faces.auto, false), isNotNull(faces.pattern)))
    .orderBy(desc(faces.createdAt))
    .limit(3000);
  return patternsOf(rows).map((row) => row.pattern);
}

/** The faces named for someone by hand (or checked after the site named them): what the site compares with. */
async function byHand(db: Db, personId: string, limit: number): Promise<Float32Array[]> {
  const rows = await db
    .select({ pattern: faces.pattern })
    .from(faces)
    .where(and(eq(faces.personId, personId), eq(faces.auto, false), isNotNull(faces.pattern)))
    .orderBy(desc(faces.createdAt))
    .limit(limit);
  return patternsOf(rows).map((row) => row.pattern);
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
  const [rows, others] = await Promise.all([
    db
      .select({ id: faces.id, memoryId: faces.memoryId, box: faces.box, pattern: faces.pattern })
      .from(faces)
      .innerJoin(memories, eq(memories.id, faces.memoryId))
      .where(and(isNull(faces.personId), eq(faces.ignored, false), notInArray(faces.id, notThem), SHOWN, CLEAR, isNotNull(faces.pattern))),
    othersByHand(db, parsed.data.personId),
  ]);
  const open = patternsOf(rows);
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
    for (const memoryId of new Set(open.map((face) => face.memoryId))) await followFaces(db, memoryId);
  }
  if (noIds.length) {
    const here = (await db.select({ id: faces.id }).from(faces).where(inArray(faces.id, noIds))).map((row) => row.id);
    if (here.length) await db.insert(facesNot).values(here.map((faceId) => ({ faceId, personId: who }))).onConflictDoNothing();
  }
  revalidatePath(`/people/${who}`);
  revalidatePath("/people");
  return { ok: true, named: await named(db, who) };
}

/** Faces on or off for the whole place; off deletes every face pattern and every answer (the first model's kept ones too, lib/face-job.ts). */
export async function setFacesOn(on: unknown): Promise<{ ok: boolean }> {
  await requireAdmin();
  if (typeof on !== "boolean") return { ok: false };
  const db = await getDb();
  if (!on) await deleteAllFaces(db);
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
  if (parsed.data.out) await forgetFacesOf(db, parsed.data.personId);
  revalidatePath(`/people/${parsed.data.personId}`);
  return { ok: true };
}

/** The faces sure enough to mark for someone without asking (lib/faces.ts: sureFaces), the nearest first. */
async function sureFor(db: Db, personId: string): Promise<{ hand: number; sure: { id: string; memoryId: string }[] }> {
  const own = await byHand(db, personId, 300);
  if (own.length < AUTO_AFTER) return { hand: own.length, sure: [] };
  const notThem = db.select({ id: facesNot.faceId }).from(facesNot).where(eq(facesNot.personId, personId));
  const [others, rows, theirs] = await Promise.all([
    othersByHand(db, personId),
    db
      .select({ id: faces.id, memoryId: faces.memoryId, pattern: faces.pattern })
      .from(faces)
      .innerJoin(memories, eq(memories.id, faces.memoryId))
      .where(and(isNull(faces.personId), eq(faces.ignored, false), notInArray(faces.id, notThem), SHOWN, CLEAR, isNotNull(faces.pattern))),
    db.select({ id: faces.memoryId }).from(faces).where(eq(faces.personId, personId)),
  ]);
  const sure = sureFaces(own, others, patternsOf(rows), new Set(theirs.map((row) => row.id)));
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
  // Checked now: photos whose faces are all named follow them ("Who's in the photo").
  const checked = rightIds.length ? await db.select({ memoryId: faces.memoryId }).from(faces).where(inArray(faces.id, rightIds)) : [];
  // As in the pass, the site takes them off (shown on the photo, to be put back).
  for (const memoryId of new Set(checked.map((row) => row.memoryId))) await followFaces(db, memoryId, true);
  revalidatePath(`/people/${who}`);
  revalidatePath("/people");
  return { ok: true, named: await named(db, who), left: await uncheckedCount(db, who) };
}

/**
 * Putting one face on a photo right (app/m/[id]/faces): it is someone else (`to`), or not the one it
 * was named for (`to` null). Anyone in the family who sees the whole place; the old name isn't
 * suggested for that face again.
 */
export async function fixFace(faceId: unknown, to: unknown): Promise<{ ok: boolean; gone?: string[]; moved?: string[] }> {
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
  // Someone is on a photo once: if another face here has their name, that one was wrong, and it moves here.
  const moved: string[] = [];
  if (target) {
    const others = await db
      .select({ id: faces.id, memoryId: faces.memoryId, addedWho: faces.addedWho })
      .from(faces)
      .where(and(eq(faces.memoryId, face.memoryId), eq(faces.personId, target), ne(faces.id, face.id)));
    for (const other of others) {
      await takeBack(db, other, target, true);
      moved.push(other.id);
    }
    await nameIt(db, face, target, viewer.id);
  }
  // Every face named now: "Who's in it" follows the faces (lib/face-fix.ts), undone in one tap (putBackOnPhoto).
  const gone = await followFaces(db, face.memoryId);
  revalidatePath(`/m/${face.memoryId}`);
  for (const id of [was, target, ...gone]) if (id) revalidatePath(`/people/${id}`);
  return { ok: true, gone, moved };
}

/**
 * "Don't know them, leave it" on a face with no name (or undone): the site never asks about it,
 * groups it or names it, and it holds nothing back; "Who's in the photo" may then follow the faces
 * (returns who left, a tap from coming back). Anyone in the family who sees the whole place, as fixFace.
 */
export async function ignoreFace(faceId: unknown, ignore: unknown): Promise<{ ok: boolean; gone?: string[] }> {
  await requireArchive();
  const parsed = z.object({ faceId: z.string().regex(ID), ignore: z.boolean() }).safeParse({ faceId, ignore });
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  if (!(await getSettings(db))?.facesOn) return { ok: false };
  const face = (
    await db
      .select({ id: faces.id, memoryId: faces.memoryId, personId: faces.personId })
      .from(faces)
      .innerJoin(memories, eq(memories.id, faces.memoryId))
      .where(and(eq(faces.id, parsed.data.faceId), SHOWN))
      .limit(1)
  )[0];
  if (!face || face.personId) return { ok: false };
  await db.update(faces).set({ ignored: parsed.data.ignore, groupId: null }).where(eq(faces.id, face.id));
  const gone = parsed.data.ignore ? await followFaces(db, face.memoryId) : [];
  revalidatePath(`/m/${face.memoryId}`);
  return { ok: true, gone };
}

/** "Keep": these people are in the photo though no face of theirs is named (followFaces leaves them). */
export async function keepOnPhoto(memoryId: unknown, personIds: unknown): Promise<{ ok: boolean }> {
  await requireArchive();
  const parsed = z.object({ memoryId: z.string().regex(ID), personIds: z.array(z.string().regex(ID)).min(1).max(50) }).safeParse({ memoryId, personIds });
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  if (!(await facesPhoto(db, parsed.data.memoryId))) return { ok: false };
  const here = (await db.select({ id: people.id }).from(people).where(inArray(people.id, parsed.data.personIds))).map((row) => row.id);
  await keptOnPhoto(db, parsed.data.memoryId, here);
  return { ok: true };
}

/**
 * "Right" on a photo's faces page (admins, as checkAuto on "Faces to look at"): the names the site
 * gave by itself there, one face (`faceId`) or all of them, count as checked; the site compares with
 * them from then on, and "Who's in the photo" follows the faces (shown on the photo, to be put back).
 */
export async function confirmFaces(memoryId: unknown, faceId: unknown = null): Promise<{ ok: boolean }> {
  await requireAdmin();
  const parsed = z.object({ memoryId: z.string().regex(ID), faceId: z.string().regex(ID).nullable() }).safeParse({ memoryId, faceId: faceId ?? null });
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  if (!(await facesPhoto(db, parsed.data.memoryId))) return { ok: false };
  await db
    .update(faces)
    .set({ auto: false })
    .where(and(eq(faces.memoryId, parsed.data.memoryId), eq(faces.auto, true), isNotNull(faces.personId), parsed.data.faceId ? eq(faces.id, parsed.data.faceId) : undefined));
  await followFaces(db, parsed.data.memoryId, true);
  revalidatePath(`/m/${parsed.data.memoryId}`);
  revalidatePath("/people");
  return { ok: true };
}

/**
 * Many photos confirmed in one go (a person's page, going through their photos: components/faces/
 * PersonScan.tsx; admins): on each, the names the site gave by itself count as checked, and "Who's
 * in the photo" follows the faces, as with "All right" on one photo (confirmFaces).
 */
export async function confirmPhotos(memoryIds: unknown): Promise<{ ok: boolean; confirmed: number }> {
  await requireAdmin();
  const parsed = z.array(z.string().regex(ID)).min(1).max(50).safeParse(memoryIds);
  if (!parsed.success) return { ok: false, confirmed: 0 };
  const db = await getDb();
  if (!(await getSettings(db))?.facesOn) return { ok: false, confirmed: 0 };
  const here = (await db.select({ id: memories.id }).from(memories).where(and(inArray(memories.id, parsed.data), eq(memories.kind, "photo"), SHOWN))).map((row) => row.id);
  if (!here.length) return { ok: false, confirmed: 0 };
  await db.update(faces).set({ auto: false }).where(and(inArray(faces.memoryId, here), eq(faces.auto, true), isNotNull(faces.personId)));
  for (const memoryId of here) await followFaces(db, memoryId, true);
  revalidatePath("/people");
  return { ok: true, confirmed: here.length };
}

/** A photo the faces work on, as for fixFace: faces on for the place, and the photo here and shown. */
async function facesPhoto(db: Db, memoryId: string): Promise<boolean> {
  if (!(await getSettings(db))?.facesOn) return false;
  const row = await db.select({ id: memories.id }).from(memories).where(and(eq(memories.id, memoryId), eq(memories.kind, "photo"), SHOWN)).limit(1);
  return row.length > 0;
}

/** Undoing what followed the faces on a photo (fixFace): they are back in its "Who's in it". */
export async function putBackOnPhoto(memoryId: unknown, personIds: unknown): Promise<{ ok: boolean }> {
  await requireArchive();
  const parsed = z.object({ memoryId: z.string().regex(ID), personIds: z.array(z.string().regex(ID)).min(1).max(50) }).safeParse({ memoryId, personIds });
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  if (!(await facesPhoto(db, parsed.data.memoryId))) return { ok: false };
  await backOnPhoto(db, parsed.data.memoryId, parsed.data.personIds);
  revalidatePath(`/m/${parsed.data.memoryId}`);
  return { ok: true };
}

export type NotFoundPhoto = { memoryId: string; src: string };

/**
 * For an admin, once the site knows someone's face (FACES_TO_LEARN named by hand): the photos where
 * they are in "Who's in it" but their face isn't found (lib/face-fix.ts). They may still be there
 * (from behind, far away), so an admin looks first, and only then they come off (takeOffPhotos).
 */
export async function notFoundPhotos(personId: unknown): Promise<{ ok: boolean; items: NotFoundPhoto[] }> {
  const viewer = await requireArchive();
  if (!isAdmin(viewer)) return { ok: false, items: [] };
  const parsed = z.string().regex(ID).safeParse(personId);
  if (!parsed.success) return { ok: false, items: [] };
  const db = await getDb();
  if (!(await facesAllowed(db)) || !(await findable(db, parsed.data))) return { ok: false, items: [] };
  const theirs = await byHand(db, parsed.data, KNOWN_EACH);
  if (theirs.length < FACES_TO_LEARN) return { ok: true, items: [] };
  const photos = await photosNotFound(db, parsed.data, theirs);
  return { ok: true, items: photos.flatMap((photo) => (mediaUrl(photo.thumb) ? [{ memoryId: photo.memoryId, src: mediaUrl(photo.thumb)! }] : [])) };
}

/** An admin takes someone off photos where their face isn't found (lib/face-fix.ts: takeOff); undone by putBackPhotos. */
export async function takeOffPhotos(personId: unknown, memoryIds: unknown): Promise<{ ok: boolean; taken: string[] }> {
  await requireAdmin();
  const parsed = z.object({ personId: z.string().regex(ID), memoryIds: z.array(z.string().regex(ID)).max(1000) }).safeParse({ personId, memoryIds });
  if (!parsed.success) return { ok: false, taken: [] };
  const taken = await takeOff(await getDb(), parsed.data.personId, parsed.data.memoryIds);
  revalidatePath(`/people/${parsed.data.personId}`);
  revalidatePath("/", "layout");
  return { ok: true, taken };
}

/** Undoing takeOffPhotos: they are back in those photos' "Who's in it". */
export async function putBackPhotos(personId: unknown, memoryIds: unknown): Promise<{ ok: boolean }> {
  await requireAdmin();
  const parsed = z.object({ personId: z.string().regex(ID), memoryIds: z.array(z.string().regex(ID)).max(1000) }).safeParse({ personId, memoryIds });
  if (!parsed.success) return { ok: false };
  await putBack(await getDb(), parsed.data.personId, parsed.data.memoryIds);
  revalidatePath(`/people/${parsed.data.personId}`);
  revalidatePath("/", "layout");
  return { ok: true };
}

/** Whether the site may name by itself the people it is very sure of, on every photo (lib/face-sweep.ts). Admins. */
export async function setFacesAuto(on: unknown): Promise<{ ok: boolean }> {
  await requireAdmin();
  if (typeof on !== "boolean") return { ok: false };
  const db = await getDb();
  await db.update(settings).set({ facesAuto: on, updatedAt: new Date() }).where(eq(settings.id, 1));
  revalidatePath("/faces");
  revalidatePath("/family");
  return { ok: true };
}

export type GroupItem = { faceId: string; memoryId: string; src: string; width: number; height: number; box: FaceBox };

/** The groups of unknown faces waiting for a name (lib/face-sweep.ts), for an admin. */
export async function faceGroupList(): Promise<{ ok: boolean; groups: { groupId: string; photos: number }[] }> {
  const viewer = await requireArchive();
  if (!isAdmin(viewer)) return { ok: false, groups: [] };
  const db = await getDb();
  if (!(await facesAllowed(db))) return { ok: false, groups: [] };
  return { ok: true, groups: await groupList(db) };
}

/** Some faces of one group to show (one a photo). */
export async function faceGroup(groupId: unknown): Promise<{ ok: boolean; items: GroupItem[] }> {
  const viewer = await requireArchive();
  if (!isAdmin(viewer)) return { ok: false, items: [] };
  const parsed = z.string().regex(ID).safeParse(groupId);
  if (!parsed.success) return { ok: false, items: [] };
  const db = await getDb();
  if (!(await facesAllowed(db))) return { ok: false, items: [] };
  const sample = await groupSample(db, parsed.data);
  return { ok: true, items: sample.flatMap((face) => (mediaUrl(face.full) ? [{ faceId: face.faceId, memoryId: face.memoryId, src: mediaUrl(face.full)!, width: face.width, height: face.height, box: face.box }] : [])) };
}

/**
 * An admin says who a group is (lib/face-sweep.ts: nameGroupFaces): the faces they saw become theirs
 * by hand, the rest of the group as named by the site, not checked yet; the faces they untapped are
 * not them.
 */
export async function nameGroup(groupId: unknown, personId: unknown, seen: unknown, notThem: unknown): Promise<{ ok: boolean; named: number }> {
  const viewer = await requireAdmin();
  const parsed = z
    .object({ groupId: z.string().regex(ID), personId: z.string().regex(ID), seen: z.array(z.string().regex(ID)).max(60), notThem: z.array(z.string().regex(ID)).max(60) })
    .safeParse({ groupId, personId, seen, notThem });
  if (!parsed.success) return { ok: false, named: 0 };
  const db = await getDb();
  if (!(await facesAllowed(db)) || !(await findable(db, parsed.data.personId))) return { ok: false, named: 0 };
  const named = await nameGroupFaces(db, parsed.data.groupId, parsed.data.personId, parsed.data.seen, parsed.data.notThem, viewer.id);
  revalidatePath(`/people/${parsed.data.personId}`);
  revalidatePath("/people");
  revalidatePath("/faces");
  return { ok: true, named };
}
