import "server-only";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, or, sql } from "drizzle-orm";
import type { Db } from "./db/client";
import { faceSweeps, faces, facesNot, memories, memoryPeople, people, peopleKeptIn } from "./db/schema";
import { knownFaces } from "./face-job";
import { decodePattern } from "./face-model";
import { AUTO_AFTER, distance, GROUP_FACE, GROUP_PHOTOS, groupFaces, MIN_FACE_SCORE, SAME_FACE, stillSure, SURE_FACE, sureFaces, type FaceBox, type Pattern } from "./faces";
import { getSettings, SHOWN } from "./memories";
import { animalsBack, followAllFaces, followFaces, siteBack } from "./face-fix";
import { refreshPortraits } from "./portrait";

/**
 * Faces put right behind the scenes, over all the photos at once (lib/faces.ts), after the scheduled
 * job has looked at the new photos (app/api/news/faces), and only once something changed since the
 * last pass (a photo, a name, an answer):
 * - the names the site gave by itself are looked at again with what is known now, and those no
 *   longer sure are taken back (recheckOwn): a fix by a member reaches every photo;
 * - when an admin lets it (settings.faces_auto), the site names the people it is very sure of on
 *   every photo (sureFaces' rule), kept as "not checked yet" and listed on /faces to be gone through;
 * - "Who's in the photo" follows the faces on every photo whose faces are named (followAllFaces);
 * - unnamed faces that look alike, and like nobody known, are grouped, to be asked about once:
 *   "Who is this?" (nameGroupFaces). Nothing is named from a group without a person's answer.
 */

/** What the faces look like now, in short: the pass runs again only when this changes. */
async function signatureOf(db: Db, auto: boolean): Promise<string> {
  const [row] = await db
    .select({
      all: count(),
      named: sql<string>`coalesce(sum(hashtext(coalesce(${faces.personId}, '') || ${faces.auto}::text || ${faces.ignored}::text)), 0)::text`,
      last: sql<string>`coalesce(max(${faces.createdAt})::text, '')`,
    })
    .from(faces);
  const [no] = await db.select({ n: count() }).from(facesNot);
  const [out] = await db.select({ n: count() }).from(people).where(eq(people.faceOptOut, true));
  // The rules too: a new version with other rules goes over everything once more.
  const rules = [SAME_FACE, SURE_FACE, GROUP_FACE, GROUP_PHOTOS, MIN_FACE_SCORE, AUTO_AFTER, "portraits-1", "follow-2", "recheck-1"].join(",");
  return [row?.all, row?.named, row?.last, no?.n, out?.n, auto ? 1 : 0, rules].join("|");
}

/** Patterns as kept, back to numbers (faces kept without one are left out). */
function decoded<T extends { pattern: string | null }>(rows: T[]): (Omit<T, "pattern"> & { pattern: Float32Array })[] {
  return rows.flatMap((row) => {
    const pattern = row.pattern ? decodePattern(row.pattern) : null;
    return pattern?.length ? [{ ...row, pattern }] : [];
  });
}

/** Names a face for someone (by the site, or by a member) and puts them in its photo's "Who's in it". */
async function nameOne(db: Db, face: { id: string; memoryId: string }, personId: string, by: string | null, auto: boolean): Promise<boolean> {
  const named = await db
    .update(faces)
    .set({ personId, namedBy: by, auto, addedWho: false, groupId: null, ignored: false })
    .where(and(eq(faces.id, face.id), isNull(faces.personId)))
    .returning({ id: faces.id });
  if (!named.length) return false;
  const added = await db.insert(memoryPeople).values({ memoryId: face.memoryId, personId }).onConflictDoNothing().returning({ id: memoryPeople.memoryId });
  if (added.length) await db.update(faces).set({ addedWho: true }).where(eq(faces.id, face.id));
  await db.delete(facesNot).where(and(eq(facesNot.faceId, face.id), eq(facesNot.personId, personId)));
  return true;
}

/**
 * The site's own names, looked at again with what is known now (lib/faces.ts: stillSure): a face
 * it named by itself (no member behind the name) that is no longer sure to be theirs waits for a name again (it may be named for
 * someone else further on in the same pass); they leave the photo if that face put them there and no
 * member kept them; and whoever the site took off that photo by itself comes back (lib/face-fix.ts:
 * siteBack). Faces members named or checked are never touched. Returns how many were taken back.
 */
async function recheckOwn(db: Db, known: Map<string, Pattern[]>): Promise<number> {
  const own = decoded(
    await db
      .select({ id: faces.id, memoryId: faces.memoryId, personId: faces.personId, addedWho: faces.addedWho, pattern: faces.pattern })
      .from(faces)
      // Only what it named on its own: a name from a member's answer for a group, or seen when the photo was added, stays.
      .where(and(eq(faces.auto, true), isNotNull(faces.personId), isNull(faces.namedBy))),
  );
  const othersOf = new Map<string, Pattern[]>();
  const others = (personId: string) => {
    if (!othersOf.has(personId)) othersOf.set(personId, [...known].filter(([id]) => id !== personId).flatMap(([, list]) => list));
    return othersOf.get(personId)!;
  };
  let freed = 0;
  for (const face of own) {
    const personId = face.personId!;
    if (stillSure(face.pattern, known.get(personId) ?? [], others(personId))) continue;
    const taken = await db
      .update(faces)
      .set({ personId: null, namedBy: null, auto: false, addedWho: null })
      .where(and(eq(faces.id, face.id), eq(faces.auto, true), eq(faces.personId, personId)))
      .returning({ id: faces.id });
    if (!taken.length) continue;
    freed += 1;
    if (face.addedWho !== false) {
      const [still, kept] = await Promise.all([
        db.select({ id: faces.id }).from(faces).where(and(eq(faces.memoryId, face.memoryId), eq(faces.personId, personId))).limit(1),
        db.select({ id: peopleKeptIn.personId }).from(peopleKeptIn).where(and(eq(peopleKeptIn.memoryId, face.memoryId), eq(peopleKeptIn.personId, personId))).limit(1),
      ]);
      if (!still.length && !kept.length) await db.delete(memoryPeople).where(and(eq(memoryPeople.memoryId, face.memoryId), eq(memoryPeople.personId, personId)));
    }
    await siteBack(db, face.memoryId);
  }
  return freed;
}

/** The pass over all faces, when something changed since the last one (`force`: always). */
export async function sweepFaces(db: Db, force = false): Promise<{ swept: boolean; named: number; freed: number; groups: number }> {
  const place = await getSettings(db);
  if (!place?.facesOn) return { swept: false, named: 0, freed: 0, groups: 0 };
  // Animals the site took off photos before their card said what they are come back (lib/face-fix.ts: animalsBack).
  await animalsBack(db);
  const before = await signatureOf(db, place.facesAuto);
  const [last] = await db.select({ signature: faceSweeps.signature }).from(faceSweeps).where(eq(faceSweeps.id, 1));
  if (!force && last?.signature === before) return { swept: false, named: 0, freed: 0, groups: 0 };

  const known = await knownFaces(db);
  // First the site's own names, looked at again: a face freed here may be named right below.
  const freed = await recheckOwn(db, known);
  // Clear faces nobody has named, on photos that are shown.
  const open = decoded(
    await db
      .select({ id: faces.id, memoryId: faces.memoryId, pattern: faces.pattern })
      .from(faces)
      .innerJoin(memories, eq(memories.id, faces.memoryId))
      .where(and(isNull(faces.personId), eq(faces.ignored, false), isNotNull(faces.pattern), SHOWN, or(isNull(faces.score), gte(faces.score, MIN_FACE_SCORE))))
      .orderBy(asc(faces.id)),
  );

  let named = 0;
  const taken = new Set<string>();
  const notThem = new Map<string, Set<string>>();
  for (const row of await db.select({ faceId: facesNot.faceId, personId: facesNot.personId }).from(facesNot)) {
    notThem.set(row.personId, (notThem.get(row.personId) ?? new Set()).add(row.faceId));
  }
  if (place.facesAuto) {
    const theirPhotos = new Map<string, Set<string>>();
    for (const row of await db.select({ memoryId: faces.memoryId, personId: faces.personId }).from(faces).where(isNotNull(faces.personId))) {
      theirPhotos.set(row.personId!, (theirPhotos.get(row.personId!) ?? new Set()).add(row.memoryId));
    }
    for (const [personId, own] of known) {
      if (own.length < AUTO_AFTER) continue;
      const others = [...known].filter(([id]) => id !== personId).flatMap(([, list]) => list);
      const no = notThem.get(personId) ?? new Set();
      const sure = sureFaces(own, others, open.filter((face) => !taken.has(face.id) && !no.has(face.id)), theirPhotos.get(personId) ?? new Set());
      for (const face of sure) {
        if (await nameOne(db, face, personId, null, true)) {
          named += 1;
          taken.add(face.id);
        }
      }
    }
  }

  // Unnamed faces like nobody known are grouped. A face near someone known is asked about on their
  // page instead, unless it was said not to be them.
  const near = (face: { id: string; pattern: Pattern }) =>
    [...known].some(([personId, own]) => !notThem.get(personId)?.has(face.id) && own.some((pattern) => distance(pattern, face.pattern) <= SAME_FACE));
  const unknown = open.filter((face) => !taken.has(face.id) && !near(face));
  const groups = groupFaces(unknown);
  await db.update(faces).set({ groupId: null }).where(isNotNull(faces.groupId));
  for (const group of groups) {
    for (let at = 0; at < group.ids.length; at += 500) await db.update(faces).set({ groupId: group.groupId }).where(inArray(faces.id, group.ids.slice(at, at + 500)));
  }

  // "Who's in the photo" follows the faces, named by members or surely by the site (lib/face-fix.ts: followAllFaces).
  await followAllFaces(db);

  // Each person's picture follows their clearest face (lib/portrait.ts); a picture that can't be cut now is tried next time.
  await refreshPortraits(db).catch((error: unknown) => console.error(`[portraits] ${error instanceof Error ? error.message : "failed"}`));

  const signature = await signatureOf(db, place.facesAuto);
  await db
    .insert(faceSweeps)
    .values({ id: 1, signature, sweptAt: new Date() })
    .onConflictDoUpdate({ target: faceSweeps.id, set: { signature, sweptAt: new Date() } });
  return { swept: true, named, freed, groups: groups.length };
}

/** The groups waiting for a name: on how many photos each is, the largest first. */
export async function groupList(db: Db): Promise<{ groupId: string; photos: number }[]> {
  const photos = sql<number>`count(distinct ${faces.memoryId})`;
  const rows = await db
    .select({ groupId: faces.groupId, photos })
    .from(faces)
    .innerJoin(memories, eq(memories.id, faces.memoryId))
    .where(and(isNotNull(faces.groupId), isNull(faces.personId), SHOWN))
    .groupBy(faces.groupId)
    .having(sql`count(distinct ${faces.memoryId}) >= ${GROUP_PHOTOS}`)
    .orderBy(desc(photos), asc(faces.groupId));
  return rows.flatMap((row) => (row.groupId ? [{ groupId: row.groupId, photos: Number(row.photos) }] : []));
}

export type GroupFace = { faceId: string; memoryId: string; full: string | null; width: number; height: number; box: FaceBox };

/** Some faces of a group to show, one a photo, the clearest first. */
export async function groupSample(db: Db, groupId: string, limit = 12): Promise<GroupFace[]> {
  const rows = await db
    .select({ faceId: faces.id, memoryId: faces.memoryId, full: memories.fullPath, width: memories.width, height: memories.height, box: faces.box })
    .from(faces)
    .innerJoin(memories, eq(memories.id, faces.memoryId))
    .where(and(eq(faces.groupId, groupId), isNull(faces.personId), SHOWN))
    .orderBy(desc(faces.score), asc(faces.id));
  const seen = new Set<string>();
  const out: GroupFace[] = [];
  for (const row of rows) {
    if (seen.has(row.memoryId)) continue;
    seen.add(row.memoryId);
    out.push({ ...row, width: row.width ?? 1200, height: row.height ?? 900 });
    if (out.length >= limit) break;
  }
  return out;
}

/**
 * A member says who a group is: every face of it is named for them (the faces they saw as named by
 * hand, the rest as named by the site, not checked yet), once a photo, never on a photo where a face
 * is theirs already or a face said not to be them; the faces they said aren't the same person leave
 * the group and are remembered as not them. Returns how many faces were named.
 */
export async function nameGroupFaces(db: Db, groupId: string, personId: string, seen: string[], notThem: string[], by: string): Promise<number> {
  const rows = await db
    .select({ id: faces.id, memoryId: faces.memoryId })
    .from(faces)
    .innerJoin(memories, eq(memories.id, faces.memoryId))
    .where(and(eq(faces.groupId, groupId), isNull(faces.personId), SHOWN))
    .orderBy(asc(faces.id));
  const out = rows.filter((row) => notThem.includes(row.id));
  if (out.length) {
    await db.insert(facesNot).values(out.map((row) => ({ faceId: row.id, personId }))).onConflictDoNothing();
    await db.update(faces).set({ groupId: null }).where(inArray(faces.id, out.map((row) => row.id)));
  }
  const saidNot = new Set((await db.select({ id: facesNot.faceId }).from(facesNot).where(eq(facesNot.personId, personId))).map((row) => row.id));
  const theirs = new Set((await db.select({ id: faces.memoryId }).from(faces).where(eq(faces.personId, personId))).map((row) => row.id));
  // The faces they saw first, so a photo with two faces of the group keeps the one they looked at.
  const rest = rows.filter((row) => !notThem.includes(row.id) && !saidNot.has(row.id)).sort((a, b) => Number(seen.includes(b.id)) - Number(seen.includes(a.id)));
  let named = 0;
  for (const face of rest) {
    if (theirs.has(face.memoryId)) continue;
    if (await nameOne(db, face, personId, by, !seen.includes(face.id))) {
      named += 1;
      theirs.add(face.memoryId);
    }
  }
  // The photos whose faces are all named now follow them ("Who's in the photo").
  // As in the pass, the site takes them off (shown on the photo, to be put back).
  for (const memoryId of new Set(rest.map((face) => face.memoryId))) await followFaces(db, memoryId, true);
  return named;
}
