import "server-only";
import { and, asc, eq, gt, inArray, isNotNull, notExists, sql } from "drizzle-orm";
import type { Db } from "./db/client";
import { faceScans, faces, memories, memoryPeople, peopleNotIn } from "./db/schema";
import { decodePattern } from "./face-model";
import { nearestFaces, type Pattern } from "./faces";
import { SHOWN } from "./memories";

/**
 * Putting "Who's in it" right by the faces (app/face-actions.ts, for admins): a whole upload once got
 * the same names "for all", so someone is in photos they aren't in. Once the site knows their face,
 * the photos with them in "Who's in it" where it doesn't find them are listed; an admin looks, and
 * takes them off in one go, which can be undone.
 */

/**
 * The photos with someone in "Who's in it" where their face isn't found: faces were found there,
 * none is named for them, and none is near their faces named by hand (`theirs`, lib/faces.ts:
 * SAME_FACE). Oldest first.
 */
export async function photosNotFound(db: Db, personId: string, theirs: Pattern[]): Promise<{ memoryId: string; thumb: string | null }[]> {
  const namedHere = db.select({ one: sql`1` }).from(faces).where(and(eq(faces.memoryId, memories.id), eq(faces.personId, personId)));
  const photos = await db
    .select({ id: memories.id, thumb: memories.thumbPath })
    .from(memoryPeople)
    .innerJoin(memories, eq(memories.id, memoryPeople.memoryId))
    .innerJoin(faceScans, eq(faceScans.memoryId, memories.id))
    .where(and(eq(memoryPeople.personId, personId), eq(memories.kind, "photo"), SHOWN, gt(faceScans.faces, 0), notExists(namedHere)))
    .orderBy(asc(memories.id))
    .limit(1000);
  if (!photos.length || !theirs.length) return [];
  const found: { memoryId: string; pattern: Float32Array }[] = [];
  for (let at = 0; at < photos.length; at += 500) {
    const rows = await db
      .select({ memoryId: faces.memoryId, pattern: faces.pattern })
      .from(faces)
      .where(and(inArray(faces.memoryId, photos.slice(at, at + 500).map((photo) => photo.id)), isNotNull(faces.pattern)));
    for (const row of rows) {
      const pattern = row.pattern ? decodePattern(row.pattern) : null;
      if (pattern?.length) found.push({ memoryId: row.memoryId, pattern });
    }
  }
  const withFaces = new Set(found.map((face) => face.memoryId));
  const near = new Set(nearestFaces(theirs, found, found.length).map((face) => face.memoryId));
  return photos.filter((photo) => withFaces.has(photo.id) && !near.has(photo.id)).map((photo) => ({ memoryId: photo.id, thumb: photo.thumb }));
}

/**
 * Takes someone off photos: they leave those photos' "Who's in it", and it is remembered so the
 * photos aren't offered for them again (lib/find-person.ts). Never a photo where a face is named
 * for them. Returns the photos they were taken off.
 */
export async function takeOff(db: Db, personId: string, memoryIds: string[]): Promise<string[]> {
  const taken: string[] = [];
  for (let at = 0; at < memoryIds.length; at += 500) {
    const part = memoryIds.slice(at, at + 500);
    const namedHere = db.select({ one: sql`1` }).from(faces).where(and(eq(faces.memoryId, memoryPeople.memoryId), eq(faces.personId, personId)));
    const rows = await db
      .delete(memoryPeople)
      .where(and(eq(memoryPeople.personId, personId), inArray(memoryPeople.memoryId, part), notExists(namedHere)))
      .returning({ id: memoryPeople.memoryId });
    taken.push(...rows.map((row) => row.id));
  }
  if (taken.length) await db.insert(peopleNotIn).values(taken.map((memoryId) => ({ memoryId, personId }))).onConflictDoNothing();
  return taken;
}

/** Undoing takeOff: they are back in those photos' "Who's in it". */
export async function putBack(db: Db, personId: string, memoryIds: string[]): Promise<void> {
  if (!memoryIds.length) return;
  const here = (await db.select({ id: memories.id }).from(memories).where(inArray(memories.id, memoryIds))).map((row) => row.id);
  if (!here.length) return;
  await db.insert(memoryPeople).values(here.map((memoryId) => ({ memoryId, personId }))).onConflictDoNothing();
  await db.delete(peopleNotIn).where(and(eq(peopleNotIn.personId, personId), inArray(peopleNotIn.memoryId, here)));
}
