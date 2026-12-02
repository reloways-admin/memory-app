"use server";

import { and, asc, count, desc, eq, inArray, isNotNull, isNull, notInArray, sql } from "drizzle-orm";
import { revalidatePath } from "next/cache";
import { z } from "zod";
import { isAdmin, requireAdmin, requireMember } from "@/lib/auth";
import { getDb, type Db } from "@/lib/db/client";
import { faceScans, faces, facesNot, members, memories, memoryPeople, people, settings } from "@/lib/db/schema";
import { FACES_TO_LEARN, nearestFaces, validBox, validPattern, type FaceBox } from "@/lib/faces";
import { newId } from "@/lib/ids";
import { getSettings, SHOWN } from "@/lib/memories";
import { mediaUrl } from "@/lib/page";

/**
 * Finding people in the photos by their faces (lib/faces.ts, components/faces/FaceFinder.tsx).
 * Members only, and only while an admin has faces turned on. The browser sends where the faces
 * are and their patterns; a member's yes names a face and puts that person in the photo's
 * "Who's in it", a no is remembered so that face isn't suggested for them again.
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

/** How far the looking has come: photos looked at, of all photos. */
export async function scanProgress(): Promise<{ ok: boolean; done: number; total: number }> {
  await requireMember();
  const db = await getDb();
  if (!(await facesAllowed(db))) return { ok: false, done: 0, total: 0 };
  const [total] = await db.select({ n: count() }).from(memories).where(isPhoto);
  const [done] = await db.select({ n: count() }).from(faceScans).innerJoin(memories, eq(memories.id, faceScans.memoryId)).where(isPhoto);
  return { ok: true, done: Number(done?.n ?? 0), total: Number(total?.n ?? 0) };
}

/** The next photos nobody has looked at for faces yet. */
export async function photosToScan(limit: unknown = 12): Promise<{ ok: boolean; items: { id: string; src: string }[] }> {
  await requireMember();
  const db = await getDb();
  if (!(await facesAllowed(db))) return { ok: false, items: [] };
  const n = Math.min(40, Math.max(1, Math.floor(Number(limit) || 12)));
  const rows = await db
    .select({ id: memories.id, full: memories.fullPath })
    .from(memories)
    .leftJoin(faceScans, eq(faceScans.memoryId, memories.id))
    .where(and(isPhoto, isNull(faceScans.memoryId)))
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
  await requireMember();
  const parsed = scanned.safeParse(input);
  if (!parsed.success) return { ok: false, faces: 0 };
  const db = await getDb();
  if (!(await facesAllowed(db))) return { ok: false, faces: 0 };
  const ids = parsed.data.map((photo) => photo.memoryId);
  const here = new Set((await db.select({ id: memories.id }).from(memories).where(and(isPhoto, inArray(memories.id, ids)))).map((row) => row.id));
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
  await requireMember();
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
    .orderBy(desc(sql`max(case when ${memoryPeople.personId} is not null then 1 else 0 end)`), asc(count()), asc(faces.memoryId))
    .limit(8)
    .offset(parsed.data.page * 8);
  if (!counted.length) return { ok: true, items: [] };
  const ids = counted.map((row) => row.id);
  const [photos, found] = await Promise.all([
    db.select({ id: memories.id, full: memories.fullPath, width: memories.width, height: memories.height }).from(memories).where(and(SHOWN, inArray(memories.id, ids))),
    db.select({ id: faces.id, memoryId: faces.memoryId, box: faces.box, personId: faces.personId, name: people.name }).from(faces).leftJoin(people, eq(people.id, faces.personId)).where(inArray(faces.memoryId, ids)),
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
  const viewer = await requireMember();
  const parsed = z.object({ faceId: z.string().regex(ID), personId: z.string().regex(ID) }).safeParse({ faceId, personId });
  if (!parsed.success) return { ok: false, named: 0 };
  const db = await getDb();
  if (!(await facesAllowed(db)) || !(await findable(db, parsed.data.personId))) return { ok: false, named: 0 };
  const face = (await db.select({ memoryId: faces.memoryId }).from(faces).where(eq(faces.id, parsed.data.faceId)).limit(1))[0];
  if (!face) return { ok: false, named: 0 };
  await db.update(faces).set({ personId: parsed.data.personId, namedBy: viewer.id }).where(eq(faces.id, parsed.data.faceId));
  await db.delete(facesNot).where(and(eq(facesNot.faceId, parsed.data.faceId), eq(facesNot.personId, parsed.data.personId)));
  await db.insert(memoryPeople).values({ memoryId: face.memoryId, personId: parsed.data.personId }).onConflictDoNothing();
  revalidatePath(`/people/${parsed.data.personId}`);
  return { ok: true, named: await named(db, parsed.data.personId) };
}

/** Takes a name back from a face (a wrong tap); "Who's in it" is left as it is. */
export async function unnameFace(faceId: unknown): Promise<{ ok: boolean }> {
  await requireMember();
  const parsed = z.string().regex(ID).safeParse(faceId);
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  await db.update(faces).set({ personId: null, namedBy: null }).where(eq(faces.id, parsed.data));
  return { ok: true };
}

export type FaceSuggestion = { faceId: string; memoryId: string; src: string; width: number; height: number; box: FaceBox; day: string | null };

/** Faces that may be them: nearest first, none named already, none they were said not to be. */
export async function faceSuggestions(personId: unknown, limit: unknown = 24): Promise<{ ok: boolean; named: number; items: FaceSuggestion[] }> {
  await requireMember();
  const parsed = z.object({ personId: z.string().regex(ID), limit: z.number().int().min(1).max(60) }).safeParse({ personId, limit: Number(limit) || 24 });
  if (!parsed.success) return { ok: false, named: 0, items: [] };
  const db = await getDb();
  if (!(await facesAllowed(db)) || !(await findable(db, parsed.data.personId))) return { ok: false, named: 0, items: [] };
  const theirs = await db.select({ pattern: faces.pattern }).from(faces).where(eq(faces.personId, parsed.data.personId)).orderBy(desc(faces.createdAt)).limit(80);
  if (theirs.length < FACES_TO_LEARN) return { ok: true, named: theirs.length, items: [] };
  const notThem = db.select({ id: facesNot.faceId }).from(facesNot).where(eq(facesNot.personId, parsed.data.personId));
  const open = await db.select({ id: faces.id, memoryId: faces.memoryId, box: faces.box, pattern: faces.pattern }).from(faces).where(and(isNull(faces.personId), notInArray(faces.id, notThem)));
  const near = nearestFaces(
    theirs.map((row) => row.pattern),
    open,
    parsed.data.limit,
  );
  if (!near.length) return { ok: true, named: theirs.length, items: [] };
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
  return { ok: true, named: theirs.length, items };
}

/** The yes and no answers to a batch of suggestions; what was left open stays a question. */
export async function answerFaces(personId: unknown, yes: unknown, no: unknown): Promise<{ ok: boolean; named: number }> {
  const viewer = await requireMember();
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
    const rows = await db.update(faces).set({ personId: who, namedBy: viewer.id }).where(and(inArray(faces.id, yesIds), isNull(faces.personId))).returning({ memoryId: faces.memoryId });
    if (rows.length) await db.insert(memoryPeople).values([...new Set(rows.map((row) => row.memoryId))].map((memoryId) => ({ memoryId, personId: who }))).onConflictDoNothing();
  }
  if (noIds.length) {
    const here = (await db.select({ id: faces.id }).from(faces).where(inArray(faces.id, noIds))).map((row) => row.id);
    if (here.length) await db.insert(facesNot).values(here.map((faceId) => ({ faceId, personId: who }))).onConflictDoNothing();
  }
  revalidatePath(`/people/${who}`);
  revalidatePath("/people");
  return { ok: true, named: await named(db, who) };
}

/** Faces on or off for the whole place; off deletes every face pattern and every answer. */
export async function setFacesOn(on: unknown): Promise<{ ok: boolean }> {
  await requireAdmin();
  if (typeof on !== "boolean") return { ok: false };
  const db = await getDb();
  if (!on) {
    await db.delete(facesNot);
    await db.delete(faces);
    await db.delete(faceScans);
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
  const viewer = await requireMember();
  const parsed = z.object({ personId: z.string().regex(ID), out: z.boolean() }).safeParse({ personId, out });
  if (!parsed.success) return { ok: false };
  const db = await getDb();
  const own = (await db.select({ personId: members.personId }).from(members).where(eq(members.id, viewer.id)).limit(1))[0]?.personId === parsed.data.personId;
  if (!own && !isAdmin(viewer)) return { ok: false };
  await db.update(people).set({ faceOptOut: parsed.data.out }).where(eq(people.id, parsed.data.personId));
  if (parsed.data.out) {
    await db.delete(faces).where(eq(faces.personId, parsed.data.personId));
    await db.delete(facesNot).where(eq(facesNot.personId, parsed.data.personId));
  }
  revalidatePath(`/people/${parsed.data.personId}`);
  return { ok: true };
}
