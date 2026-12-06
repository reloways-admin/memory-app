import "server-only";
import { and, asc, desc, eq, gt, inArray, isNotNull, notExists, sql } from "drizzle-orm";
import type { Db } from "./db/client";
import { faceScans, faces, facesNot, memories, memoryPeople, people, peopleKeptIn, peopleNotIn } from "./db/schema";
import { decodePattern } from "./face-model";
import { clearFace, nearestFaces, strayFaces, type FaceBox, type Pattern } from "./faces";
import { animalOf } from "./find-words";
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
  if (taken.length) await notInByHand(db, taken.map((memoryId) => ({ memoryId, personId })));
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
 * or fixes a face (app/face-actions.ts), and in the pass over all photos (`bySite`: the site took
 * them off by itself, shown on the photo to be put back). Where the site named a face by itself,
 * only when no face there waits for a name at all, not even an unclear one (someone far behind may
 * still be in it). Never someone a member kept. Returns who went.
 */
export async function followFaces(db: Db, memoryId: string, bySite = false): Promise<string[]> {
  // A face a member said they don't know counts for nothing here (ignored).
  const found = await db.select({ personId: faces.personId, score: faces.score, auto: faces.auto }).from(faces).where(and(eq(faces.memoryId, memoryId), eq(faces.ignored, false)));
  if (!followsNow(found)) return [];
  const named = new Set(found.flatMap((face) => (face.personId ? [face.personId] : [])));
  const [who, kept] = await Promise.all([
    db
      .select({ id: memoryPeople.personId, faceOptOut: people.faceOptOut, relation: people.relation })
      .from(memoryPeople)
      .innerJoin(people, eq(people.id, memoryPeople.personId))
      .where(eq(memoryPeople.memoryId, memoryId)),
    db.select({ id: peopleKeptIn.personId }).from(peopleKeptIn).where(eq(peopleKeptIn.memoryId, memoryId)),
  ]);
  // Never someone a member said is in it without their face (put back, kept, added by hand), nor
  // anyone the faces can't show (an animal, someone who asked not to be found).
  const stay = new Set(kept.map((row) => row.id));
  const gone = who.filter((row) => findable(row) && !named.has(row.id) && !stay.has(row.id)).map((row) => row.id);
  if (!gone.length) return [];
  await db.delete(memoryPeople).where(and(eq(memoryPeople.memoryId, memoryId), inArray(memoryPeople.personId, gone)));
  const rows = gone.map((personId) => ({ memoryId, personId }));
  if (bySite) await db.insert(peopleNotIn).values(rows.map((row) => ({ ...row, bySite: true }))).onConflictDoNothing();
  else await notInByHand(db, rows);
  return gone;
}

/**
 * Whether the faces can ever show someone: not an animal (the face model knows only people), and
 * not someone who asked not to be found. Others are never taken off a photo for want of a face.
 */
function findable(person: { faceOptOut: boolean; relation: string | null }): boolean {
  return !person.faceOptOut && !animalOf(person.relation);
}

/** "Not in this photo" as a member said it (or did it): it stands over what the site took off by itself. */
export async function notInByHand(db: Db, rows: { memoryId: string; personId: string }[]): Promise<void> {
  if (!rows.length) return;
  await db
    .insert(peopleNotIn)
    .values(rows.map((row) => ({ ...row, bySite: false })))
    .onConflictDoUpdate({ target: [peopleNotIn.memoryId, peopleNotIn.personId], set: { bySite: false } });
}

/** Whether "Who's in the photo" may follow a photo's faces now (followFaces' rule). */
function followsNow(found: { personId: string | null; score: number | null; auto: boolean }[]): boolean {
  if (!found.some((face) => face.personId)) return false;
  if (found.some((face) => !face.personId && clearFace(face.score))) return false;
  return !(found.some((face) => face.personId && face.auto) && found.some((face) => !face.personId));
}

/**
 * Who the site took off a photo by itself comes back (lib/face-sweep.ts, when a face it had named
 * there by itself is no longer sure): what it followed is gone. Returns who came back.
 */
export async function siteBack(db: Db, memoryId: string): Promise<string[]> {
  const rows = await db
    .delete(peopleNotIn)
    .where(and(eq(peopleNotIn.memoryId, memoryId), eq(peopleNotIn.bySite, true)))
    .returning({ id: peopleNotIn.personId });
  if (rows.length) await db.insert(memoryPeople).values(rows.map((row) => ({ memoryId, personId: row.id }))).onConflictDoNothing();
  return rows.map((row) => row.id);
}

/**
 * Animals the site took off photos by itself, before their card said they are one (lib/find-words.ts:
 * animalOf; the faces can't show them, so they are never taken off for want of a face), come back to
 * those photos: only what the site took off, never what a member did. Everyone's, or one card's.
 * Returns how many came back.
 */
export async function animalsBack(db: Db, personId?: string): Promise<number> {
  const rows = await db
    .select({ memoryId: peopleNotIn.memoryId, personId: peopleNotIn.personId, relation: people.relation })
    .from(peopleNotIn)
    .innerJoin(people, eq(people.id, peopleNotIn.personId))
    .where(and(eq(peopleNotIn.bySite, true), personId ? eq(peopleNotIn.personId, personId) : undefined));
  const back = rows.filter((row) => animalOf(row.relation));
  const byAnimal = new Map<string, string[]>();
  for (const row of back) byAnimal.set(row.personId, [...(byAnimal.get(row.personId) ?? []), row.memoryId]);
  for (const [animal, photoIds] of byAnimal) {
    for (let at = 0; at < photoIds.length; at += 500) {
      const part = photoIds.slice(at, at + 500);
      await db.insert(memoryPeople).values(part.map((memoryId) => ({ memoryId, personId: animal }))).onConflictDoNothing();
      await db.delete(peopleNotIn).where(and(eq(peopleNotIn.personId, animal), eq(peopleNotIn.bySite, true), inArray(peopleNotIn.memoryId, part)));
    }
  }
  return back.length;
}

/** Who the site took off a photo by itself (shown there, to be put back: app/face-actions.ts: putBackOnPhoto). */
export async function takenOffBySite(db: Db, memoryId: string): Promise<string[]> {
  const onIt = db.select({ one: sql`1` }).from(memoryPeople).where(and(eq(memoryPeople.memoryId, peopleNotIn.memoryId), eq(memoryPeople.personId, peopleNotIn.personId)));
  const rows = await db
    .select({ id: peopleNotIn.personId })
    .from(peopleNotIn)
    .where(and(eq(peopleNotIn.memoryId, memoryId), eq(peopleNotIn.bySite, true), notExists(onIt)))
    .orderBy(asc(peopleNotIn.createdAt));
  return rows.map((row) => row.id);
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

/**
 * A member took these people out of a memory's "Who's in the photo" by hand (app/actions.ts:
 * updateMemory): the names and the faces are one list, so their names leave its faces too, which
 * are then waiting for a name again, and the site won't put them back there (faces_not). They are
 * remembered as not in it, and no longer kept.
 */
export async function leftPhoto(db: Db, memoryId: string, personIds: string[]): Promise<void> {
  if (!personIds.length) return;
  const named = await db.select({ id: faces.id, personId: faces.personId }).from(faces).where(and(eq(faces.memoryId, memoryId), inArray(faces.personId, personIds)));
  if (named.length) {
    await db.update(faces).set({ personId: null, namedBy: null, auto: false, addedWho: null, groupId: null }).where(inArray(faces.id, named.map((face) => face.id)));
    await db.insert(facesNot).values(named.flatMap((face) => (face.personId ? [{ faceId: face.id, personId: face.personId }] : []))).onConflictDoNothing();
  }
  await notInByHand(db, personIds.map((personId) => ({ memoryId, personId })));
  await db.delete(peopleKeptIn).where(and(eq(peopleKeptIn.memoryId, memoryId), inArray(peopleKeptIn.personId, personIds)));
}

/** A member said these people are in the photo though no face of theirs is named there: followFaces leaves them. */
export async function keptOnPhoto(db: Db, memoryId: string, personIds: string[]): Promise<void> {
  if (!personIds.length) return;
  await db.insert(peopleKeptIn).values(personIds.map((personId) => ({ memoryId, personId }))).onConflictDoNothing();
}

/**
 * The pass over all photos (lib/face-sweep.ts): every photo whose faces are named, by members or
 * surely by the site, follows them (followFaces, by the site). Returns how many people left photos.
 */
export async function followAllFaces(db: Db): Promise<number> {
  const rows = await db.select({ memoryId: faces.memoryId, personId: faces.personId, score: faces.score, auto: faces.auto }).from(faces).where(eq(faces.ignored, false));
  const byPhoto = new Map<string, typeof rows>();
  for (const row of rows) byPhoto.set(row.memoryId, [...(byPhoto.get(row.memoryId) ?? []), row]);
  const ready = [...byPhoto.entries()].filter(([, list]) => followsNow(list)).map(([memoryId]) => memoryId);
  if (!ready.length) return 0;
  const whoOn = new Map<string, string[]>();
  const keptOn = new Set<string>();
  for (let at = 0; at < ready.length; at += 500) {
    const part = ready.slice(at, at + 500);
    const who = await db
      .select({ memoryId: memoryPeople.memoryId, personId: memoryPeople.personId, faceOptOut: people.faceOptOut, relation: people.relation })
      .from(memoryPeople)
      .innerJoin(people, eq(people.id, memoryPeople.personId))
      .where(inArray(memoryPeople.memoryId, part));
    for (const row of who) if (findable(row)) whoOn.set(row.memoryId, [...(whoOn.get(row.memoryId) ?? []), row.personId]);
    for (const row of await db.select({ memoryId: peopleKeptIn.memoryId, personId: peopleKeptIn.personId }).from(peopleKeptIn).where(inArray(peopleKeptIn.memoryId, part))) {
      keptOn.add(`${row.memoryId} ${row.personId}`);
    }
  }
  // Everyone to take off, then in a few large steps (the first pass after a change may meet many photos).
  const gone: { memoryId: string; personId: string }[] = [];
  for (const memoryId of ready) {
    const named = new Set((byPhoto.get(memoryId) ?? []).flatMap((face) => (face.personId ? [face.personId] : [])));
    for (const personId of whoOn.get(memoryId) ?? []) if (!named.has(personId) && !keptOn.has(`${memoryId} ${personId}`)) gone.push({ memoryId, personId });
  }
  for (let at = 0; at < gone.length; at += 300) {
    const part = gone.slice(at, at + 300);
    const pairs = sql.join(
      part.map((row) => sql`(${row.memoryId}, ${row.personId})`),
      sql`, `,
    );
    await db.delete(memoryPeople).where(sql`(${memoryPeople.memoryId}, ${memoryPeople.personId}) in (${pairs})`);
    await db.insert(peopleNotIn).values(part.map((row) => ({ ...row, bySite: true }))).onConflictDoNothing();
  }
  return gone.length;
}

/**
 * Where a photo stands, its stamp: "confirmed" (every face named by members), "site" (the site
 * named some by itself, surely), "look" (a face or a name the site can't settle, asked on /who).
 * No stamp: no face named and nothing to ask (no faces, or only strangers).
 */
export type Stamp = "confirmed" | "site" | "look";

type FaceRow = { personId: string | null; score: number | null; auto: boolean };

/** One photo's match of faces and names: who may be an unnamed face (`options`), and names without a face nobody kept (`extras`). */
function matchOf(list: FaceRow[], who: string[], kept: (personId: string) => boolean) {
  const named = new Set(list.flatMap((face) => (face.personId ? [face.personId] : [])));
  const open = list.some((face) => !face.personId && clearFace(face.score));
  const options = who.filter((id) => !named.has(id));
  const extras = options.filter((id) => !kept(id));
  const look = open ? options.length > 0 : named.size > 0 && extras.length > 0;
  const stamp: Stamp | null = look ? "look" : named.size === 0 ? null : list.some((face) => face.personId && face.auto) ? "site" : "confirmed";
  return { open, options, extras, stamp };
}

/** The faces, names (of people who may be found) and kept names of some photos, by photo. */
async function matchData(db: Db, photoIds: string[]) {
  const facesOn = new Map<string, (FaceRow & { id: string; box: FaceBox })[]>();
  const whoOn = new Map<string, string[]>();
  const keptOn = new Set<string>();
  for (let at = 0; at < photoIds.length; at += 500) {
    const part = photoIds.slice(at, at + 500);
    const [found, who, kept] = await Promise.all([
      db.select({ id: faces.id, memoryId: faces.memoryId, box: faces.box, personId: faces.personId, score: faces.score, auto: faces.auto }).from(faces).where(and(inArray(faces.memoryId, part), eq(faces.ignored, false))),
      db
        .select({ memoryId: memoryPeople.memoryId, personId: memoryPeople.personId, faceOptOut: people.faceOptOut, relation: people.relation })
        .from(memoryPeople)
        .innerJoin(people, eq(people.id, memoryPeople.personId))
        .where(and(inArray(memoryPeople.memoryId, part), eq(people.faceOptOut, false))),
      db.select({ memoryId: peopleKeptIn.memoryId, personId: peopleKeptIn.personId }).from(peopleKeptIn).where(inArray(peopleKeptIn.memoryId, part)),
    ]);
    for (const row of found) facesOn.set(row.memoryId, [...(facesOn.get(row.memoryId) ?? []), row]);
    for (const row of who) if (findable(row)) whoOn.set(row.memoryId, [...(whoOn.get(row.memoryId) ?? []), row.personId]);
    for (const row of kept) keptOn.add(`${row.memoryId} ${row.personId}`);
  }
  // The bits of a face the finder took for faces of their own (an ear, a chin) don't count (lib/faces.ts: strayFaces).
  for (const [memoryId, list] of facesOn) {
    const stray = strayFaces(list);
    if (stray.size) facesOn.set(memoryId, list.filter((face) => !stray.has(face.id)));
  }
  return { facesOn, whoOn, keptOn };
}

/** The stamps of some photos (those without one are left out). */
export async function photoStamps(db: Db, memoryIds: string[]): Promise<Map<string, Stamp>> {
  const { facesOn, whoOn, keptOn } = await matchData(db, memoryIds);
  const out = new Map<string, Stamp>();
  for (const [memoryId, list] of facesOn) {
    const { stamp } = matchOf(list, whoOn.get(memoryId) ?? [], (id) => keptOn.has(`${memoryId} ${id}`));
    if (stamp) out.set(memoryId, stamp);
  }
  return out;
}

/** How many photos have each stamp: of all photos shown, or of some (a person's). */
export async function stampCounts(db: Db, memoryIds?: string[]): Promise<Record<Stamp, number>> {
  const ids =
    memoryIds ??
    (await db.selectDistinct({ id: faces.memoryId }).from(faces).innerJoin(memories, eq(memories.id, faces.memoryId)).where(and(eq(memories.kind, "photo"), SHOWN))).map((row) => row.id);
  const counts: Record<Stamp, number> = { confirmed: 0, site: 0, look: 0 };
  for (const stamp of (await photoStamps(db, ids)).values()) counts[stamp] += 1;
  return counts;
}

/**
 * A photo to ask about: its faces (`auto`: named by the site itself, nobody checked yet); who is in
 * "Who's in the photo" without a named face there (`options`); and of them, those nobody kept there
 * (`extras`), asked about once every face is named.
 */
export type WhoPhoto = {
  memoryId: string;
  full: string;
  width: number;
  height: number;
  faces: { id: string; box: FaceBox; personId: string | null; auto: boolean }[];
  options: string[];
  extras: string[];
};

/**
 * The photos where "Who's in the photo" and the faces don't match yet (the page /who):
 * - a clear face nobody has named, and people in "Who's in the photo" without a face named there,
 *   so one of them may be it;
 * - or every clear face named, by a member or by the site itself, and still people in "Who's in
 *   the photo" without a face there whom nobody kept, and the pass couldn't settle it (a face it
 *   named waits beside one too unclear to tell): are they really not in it?
 * Their stamp is "look" (photoStamps).
 * Of everyone's photos for an admin (`authorId` null), else of the photos someone added
 * themselves; or only those about one person (`personId`). The newest first.
 */
export async function photosToAsk(db: Db, authorId: string | null, limit = 400, personId?: string): Promise<WhoPhoto[]> {
  const theirs = and(eq(memories.kind, "photo"), SHOWN, isNotNull(memories.fullPath), authorId ? eq(memories.authorId, authorId) : undefined);
  const withFaces = db.selectDistinct({ id: faces.memoryId }).from(faces);
  const [rows, who, kept] = await Promise.all([
    db
      .select({ id: faces.id, memoryId: faces.memoryId, box: faces.box, personId: faces.personId, score: faces.score, auto: faces.auto, full: memories.fullPath, width: memories.width, height: memories.height, created: memories.createdAt })
      .from(faces)
      .innerJoin(memories, eq(memories.id, faces.memoryId))
      .where(and(theirs, eq(faces.ignored, false))),
    db
      .select({ memoryId: memoryPeople.memoryId, personId: memoryPeople.personId, faceOptOut: people.faceOptOut, relation: people.relation })
      .from(memoryPeople)
      .innerJoin(memories, eq(memories.id, memoryPeople.memoryId))
      .innerJoin(people, eq(people.id, memoryPeople.personId))
      .where(and(theirs, eq(people.faceOptOut, false), inArray(memoryPeople.memoryId, withFaces))),
    db.select({ memoryId: peopleKeptIn.memoryId, personId: peopleKeptIn.personId }).from(peopleKeptIn),
  ]);
  const byPhoto = new Map<string, typeof rows>();
  for (const row of rows) byPhoto.set(row.memoryId, [...(byPhoto.get(row.memoryId) ?? []), row]);
  // Not asked about: the bits of a face the finder took for faces of their own (lib/faces.ts: strayFaces).
  for (const [memoryId, list] of byPhoto) {
    const stray = strayFaces(list);
    if (stray.size) byPhoto.set(memoryId, list.filter((face) => !stray.has(face.id)));
  }
  const whoOn = new Map<string, string[]>();
  for (const row of who) if (findable(row)) whoOn.set(row.memoryId, [...(whoOn.get(row.memoryId) ?? []), row.personId]);
  const keptOn = new Set(kept.map((row) => `${row.memoryId} ${row.personId}`));
  const out: (WhoPhoto & { created: number })[] = [];
  for (const [memoryId, list] of byPhoto) {
    const { options, extras, stamp } = matchOf(list, whoOn.get(memoryId) ?? [], (id) => keptOn.has(`${memoryId} ${id}`));
    if (stamp !== "look") continue;
    // About one person only (their page's "Look at them"): named on a face there, or a name there without one.
    if (personId && !options.includes(personId) && !list.some((face) => face.personId === personId)) continue;
    const first = list[0];
    out.push({
      memoryId,
      full: first.full!,
      width: first.width ?? 1200,
      height: first.height ?? 900,
      faces: list
        .filter((face) => face.personId || clearFace(face.score))
        .sort((a, b) => a.box.x - b.box.x || a.box.y - b.box.y)
        .map((face) => ({ id: face.id, box: face.box, personId: face.personId, auto: face.auto })),
      options,
      extras,
      created: first.created.getTime(),
    });
  }
  return out
    .sort((a, b) => b.created - a.created)
    .slice(0, limit)
    .map((photo) => ({ memoryId: photo.memoryId, full: photo.full, width: photo.width, height: photo.height, faces: photo.faces, options: photo.options, extras: photo.extras }));
}

/** A photo the site named someone on by itself, to be confirmed (app/faces, "Marked by the site"). */
export type SitePhoto = { memoryId: string; thumb: string; title: string; text: string; autoIds: string[] };

/**
 * The photos whose names are all matched and at least one was named by the site by itself, nobody
 * having checked it yet (the "site" stamp), the newest first; only those with someone on them when
 * `personId` is given (named on a face there, or in "Who's in it"). `total` counts them all, `photos`
 * holds the first `limit`.
 */
export async function photosToConfirm(db: Db, personId?: string, limit = 300): Promise<{ total: number; photos: SitePhoto[] }> {
  const onPhoto = and(eq(memories.kind, "photo"), SHOWN, isNotNull(memories.thumbPath));
  const marked = await db
    .selectDistinct({ id: faces.memoryId })
    .from(faces)
    .innerJoin(memories, eq(memories.id, faces.memoryId))
    .where(and(onPhoto, eq(faces.auto, true), isNotNull(faces.personId), eq(faces.ignored, false)));
  let ids = marked.map((row) => row.id);
  if (personId && ids.length) {
    const theirs = new Set<string>();
    for (let at = 0; at < ids.length; at += 500) {
      const part = ids.slice(at, at + 500);
      const [onFace, inIt] = await Promise.all([
        db.selectDistinct({ id: faces.memoryId }).from(faces).where(and(inArray(faces.memoryId, part), eq(faces.personId, personId))),
        db.selectDistinct({ id: memoryPeople.memoryId }).from(memoryPeople).where(and(inArray(memoryPeople.memoryId, part), eq(memoryPeople.personId, personId))),
      ]);
      for (const row of [...onFace, ...inIt]) theirs.add(row.id);
    }
    ids = ids.filter((id) => theirs.has(id));
  }
  const stamps = await photoStamps(db, ids);
  const site = ids.filter((id) => stamps.get(id) === "site");
  if (!site.length) return { total: 0, photos: [] };
  const rows = await db
    .select({ id: memories.id, thumb: memories.thumbPath, title: memories.title, text: memories.text })
    .from(memories)
    .where(inArray(memories.id, site))
    .orderBy(desc(memories.createdAt), asc(memories.id))
    .limit(limit);
  const shownIds = rows.map((row) => row.id);
  const auto = shownIds.length
    ? await db
        .select({ memoryId: faces.memoryId, personId: faces.personId })
        .from(faces)
        .where(and(inArray(faces.memoryId, shownIds), eq(faces.auto, true), eq(faces.ignored, false), isNotNull(faces.personId)))
    : [];
  const autoOn = new Map<string, string[]>();
  for (const row of auto) if (row.personId && !autoOn.get(row.memoryId)?.includes(row.personId)) autoOn.set(row.memoryId, [...(autoOn.get(row.memoryId) ?? []), row.personId]);
  return {
    total: site.length,
    photos: rows.map((row) => ({ memoryId: row.id, thumb: row.thumb!, title: row.title ?? "", text: row.text ?? "", autoIds: autoOn.get(row.id) ?? [] })),
  };
}
