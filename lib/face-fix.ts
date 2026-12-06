import "server-only";
import { and, asc, eq, gt, inArray, isNotNull, notExists, sql } from "drizzle-orm";
import type { Db } from "./db/client";
import { faceScans, faces, memories, memoryPeople, people, peopleKeptIn, peopleNotIn } from "./db/schema";
import { decodePattern } from "./face-model";
import { clearFace, nearestFaces, type FaceBox, type Pattern } from "./faces";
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

/**
 * "Who's in it" follows the faces named on a photo: once every clear face there is named, the
 * people in it whose face isn't on the photo go (remembered as not in it, lib/find-person.ts), so
 * names put on a whole upload "for all" leave the photos they aren't in. Run after a member names
 * or fixes a face (app/face-actions.ts), never after what the site named by itself. Returns who went.
 */
export async function followFaces(db: Db, memoryId: string, checkedOnly = false): Promise<string[]> {
  const found = await db.select({ personId: faces.personId, score: faces.score, auto: faces.auto }).from(faces).where(eq(faces.memoryId, memoryId));
  const named = new Set(found.flatMap((face) => (face.personId ? [face.personId] : [])));
  if (named.size === 0 || found.some((face) => !face.personId && clearFace(face.score))) return [];
  // Behind the scenes, only faces a member named or checked decide (never the site's own guesses).
  if (checkedOnly && found.some((face) => face.personId && face.auto)) return [];
  const [who, kept] = await Promise.all([
    db.select({ id: memoryPeople.personId }).from(memoryPeople).where(eq(memoryPeople.memoryId, memoryId)),
    db.select({ id: peopleKeptIn.personId }).from(peopleKeptIn).where(eq(peopleKeptIn.memoryId, memoryId)),
  ]);
  // Never someone a member said is in it without their face (put back, kept, added by hand).
  const stay = new Set(kept.map((row) => row.id));
  const gone = who.map((row) => row.id).filter((id) => !named.has(id) && !stay.has(id));
  if (!gone.length) return [];
  await db.delete(memoryPeople).where(and(eq(memoryPeople.memoryId, memoryId), inArray(memoryPeople.personId, gone)));
  await db.insert(peopleNotIn).values(gone.map((personId) => ({ memoryId, personId }))).onConflictDoNothing();
  return gone;
}

/** Undoing followFaces: they are back in the photo's "Who's in it", and stay there though no face of theirs is named. */
export async function backOnPhoto(db: Db, memoryId: string, personIds: string[]): Promise<void> {
  if (!personIds.length) return;
  const here = (await db.select({ id: people.id }).from(people).where(inArray(people.id, personIds))).map((row) => row.id);
  if (!here.length) return;
  await db.insert(memoryPeople).values(here.map((personId) => ({ memoryId, personId }))).onConflictDoNothing();
  await db.delete(peopleNotIn).where(and(eq(peopleNotIn.memoryId, memoryId), inArray(peopleNotIn.personId, here)));
  await keptOnPhoto(db, memoryId, here);
}

/** A member said these people are in the photo though no face of theirs is named there: followFaces leaves them. */
export async function keptOnPhoto(db: Db, memoryId: string, personIds: string[]): Promise<void> {
  if (!personIds.length) return;
  await db.insert(peopleKeptIn).values(personIds.map((personId) => ({ memoryId, personId }))).onConflictDoNothing();
}

/**
 * The pass over all photos (lib/face-sweep.ts): every photo whose faces are all named by members
 * (or checked) follows them (followFaces). Returns how many people left how many photos.
 */
export async function followAllFaces(db: Db): Promise<number> {
  const rows = await db.select({ memoryId: faces.memoryId, personId: faces.personId, score: faces.score, auto: faces.auto }).from(faces);
  const byPhoto = new Map<string, typeof rows>();
  for (const row of rows) byPhoto.set(row.memoryId, [...(byPhoto.get(row.memoryId) ?? []), row]);
  const ready = [...byPhoto.entries()]
    .filter(([, list]) => list.some((face) => face.personId) && !list.some((face) => (!face.personId && clearFace(face.score)) || (face.personId && face.auto)))
    .map(([memoryId]) => memoryId);
  if (!ready.length) return 0;
  const who = await db.select({ memoryId: memoryPeople.memoryId, personId: memoryPeople.personId }).from(memoryPeople).where(inArray(memoryPeople.memoryId, ready));
  let gone = 0;
  for (const memoryId of ready) {
    const named = new Set((byPhoto.get(memoryId) ?? []).flatMap((face) => (face.personId ? [face.personId] : [])));
    if (!who.some((row) => row.memoryId === memoryId && !named.has(row.personId))) continue;
    gone += (await followFaces(db, memoryId, true)).length;
  }
  return gone;
}

/** A photo to ask about: its faces, and who is in "Who's in the photo" without a named face there. */
export type WhoPhoto = { memoryId: string; full: string; width: number; height: number; faces: { id: string; box: FaceBox; personId: string | null }[]; options: string[] };

/**
 * The photos where "Who's in the photo" and the faces don't match yet (the page /who): a clear face
 * nobody has named, and people in "Who's in the photo" without a face named there, so one of them
 * may be it. Of everyone's photos for an admin (`authorId` null), else of the photos someone added
 * themselves. The newest first.
 */
export async function photosToAsk(db: Db, authorId: string | null, limit = 400): Promise<WhoPhoto[]> {
  const rows = await db
    .select({ id: faces.id, memoryId: faces.memoryId, box: faces.box, personId: faces.personId, score: faces.score, full: memories.fullPath, width: memories.width, height: memories.height, created: memories.createdAt })
    .from(faces)
    .innerJoin(memories, eq(memories.id, faces.memoryId))
    .where(and(eq(memories.kind, "photo"), SHOWN, isNotNull(memories.fullPath), authorId ? eq(memories.authorId, authorId) : undefined));
  const byPhoto = new Map<string, typeof rows>();
  for (const row of rows) byPhoto.set(row.memoryId, [...(byPhoto.get(row.memoryId) ?? []), row]);
  const open = [...byPhoto.entries()].filter(([, list]) => list.some((face) => !face.personId && clearFace(face.score))).map(([memoryId]) => memoryId);
  if (!open.length) return [];
  const who: { memoryId: string; personId: string }[] = [];
  for (let at = 0; at < open.length; at += 500) {
    who.push(
      ...(await db
        .select({ memoryId: memoryPeople.memoryId, personId: memoryPeople.personId })
        .from(memoryPeople)
        .innerJoin(people, eq(people.id, memoryPeople.personId))
        .where(and(inArray(memoryPeople.memoryId, open.slice(at, at + 500)), eq(people.faceOptOut, false)))),
    );
  }
  const out: (WhoPhoto & { created: number })[] = [];
  for (const memoryId of open) {
    const list = byPhoto.get(memoryId)!;
    const named = new Set(list.flatMap((face) => (face.personId ? [face.personId] : [])));
    const options = who.filter((row) => row.memoryId === memoryId && !named.has(row.personId)).map((row) => row.personId);
    if (!options.length) continue;
    const first = list[0];
    out.push({
      memoryId,
      full: first.full!,
      width: first.width ?? 1200,
      height: first.height ?? 900,
      faces: list.filter((face) => face.personId || clearFace(face.score)).map((face) => ({ id: face.id, box: face.box, personId: face.personId })),
      options,
      created: first.created.getTime(),
    });
  }
  return out
    .sort((a, b) => b.created - a.created)
    .slice(0, limit)
    .map((photo) => ({ memoryId: photo.memoryId, full: photo.full, width: photo.width, height: photo.height, faces: photo.faces, options: photo.options }));
}
