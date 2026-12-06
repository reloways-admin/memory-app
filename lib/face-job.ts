import "server-only";
import { and, asc, count, desc, eq, gte, inArray, isNotNull, isNull, lt, sql } from "drizzle-orm";
import type { Db } from "./db/client";
import { faceScans, faceScansFirst, faces, facesFirst, facesNot, facesNotFirst, faceTrials, faceTrialScans, faceWaits, memories, people } from "./db/schema";
import { decodePattern, encodePattern, iou } from "./face-model";
import { KNOWN_EACH, type FaceBox } from "./faces";
import { newId } from "./ids";
import { getSettings } from "./memories";
import { dropPortraits } from "./portrait";
import { readMedia } from "./storage";

/**
 * Faces behind the scenes (lib/faces.ts): a scheduled job (app/api/news/faces) looks at the photos
 * nobody has looked at yet, a few minutes at a time, with the face model on this site's own server
 * (lib/face-server.ts). Photos added on the add page are mostly looked at already, while they are
 * being added (app/api/faces/look); this finds the rest (an import, an album, a photo whose look
 * failed). Only while faces are on for the place.
 */

/** A face as the model finds it. */
export type LookedFace = { box: FaceBox; points: number[]; score: number; pattern: Float32Array };
export type Look = (file: Buffer) => Promise<LookedFace[]>;

const isPhoto = and(eq(memories.kind, "photo"), isNotNull(memories.fullPath));

/** A photo whose look began but never ended (its job was stopped) is looked at again after this long. */
const STUCK_MS = 15 * 60 * 1000;

/** Faces found on photos being added wait this long for the photos to be saved (app/api/faces/look). */
export const WAIT_MS = 2 * 24 * 60 * 60 * 1000;

/** The same face as found before, when two boxes overlap this much (as migration 0051 paired the two models' faces). */
export const SAME_SPOT = 0.3;

/** A stored photo's bytes (null when it isn't there). */
export async function bytesOf(file: string): Promise<Buffer | null> {
  const media = await readMedia(file);
  if (!media || media === "unsatisfiable") return null;
  return Buffer.isBuffer(media.body) ? media.body : Buffer.from(await new Response(media.body as ReadableStream).arrayBuffer());
}

/** The next photos to look at: those with a face named already first (it gets its pattern), then the rest, oldest first. */
async function nextPhotos(db: Db, n: number): Promise<{ id: string; fullPath: string }[]> {
  const named = sql<boolean>`exists (select 1 from ${faces} where ${faces.memoryId} = ${memories.id} and ${faces.personId} is not null)`;
  const rows = await db
    .select({ id: memories.id, fullPath: memories.fullPath })
    .from(memories)
    .leftJoin(faceScans, eq(faceScans.memoryId, memories.id))
    .where(and(isPhoto, isNull(faceScans.memoryId)))
    .orderBy(desc(named), asc(memories.id))
    .limit(n);
  return rows.flatMap((row) => (row.fullPath ? [{ id: row.id, fullPath: row.fullPath }] : []));
}

/**
 * Keeps what was found on one photo. A face already there without a pattern (named on the first
 * model's face, which the second didn't find then: migration 0051) takes the pattern of the face found
 * at its spot, and keeps its name. Returns how many faces the photo has now.
 */
export async function keepFound(db: Db, memoryId: string, found: LookedFace[]): Promise<number> {
  const waiting = await db.select({ id: faces.id, box: faces.box }).from(faces).where(and(eq(faces.memoryId, memoryId), isNull(faces.pattern)));
  const fresh: (typeof faces.$inferInsert)[] = [];
  const taken = new Set<string>();
  for (const face of found) {
    const spot = waiting
      .filter((old) => !taken.has(old.id))
      .map((old) => ({ old, overlap: iou(old.box, face.box) }))
      .filter((item) => item.overlap >= SAME_SPOT)
      .sort((a, b) => b.overlap - a.overlap)[0];
    const values = { box: face.box, points: face.points, score: face.score, pattern: encodePattern(face.pattern) };
    if (spot) {
      taken.add(spot.old.id);
      await db.update(faces).set(values).where(eq(faces.id, spot.old.id));
    } else {
      fresh.push({ id: newId(), memoryId, ...values });
    }
  }
  // All of a photo's new faces in one go: a look stopped halfway leaves none or all.
  if (fresh.length) await db.insert(faces).values(fresh);
  return waiting.length + fresh.length;
}

/** Faces found while photos were being added, never saved (the page was left): they go after WAIT_MS. */
export async function dropOldWaits(db: Db): Promise<void> {
  await db.delete(faceWaits).where(lt(faceWaits.createdAt, new Date(Date.now() - WAIT_MS)));
}

/**
 * Looks at photos until `budgetMs` has passed. Each photo is claimed first (a scan row with -1
 * faces), so two jobs at once never look at the same one.
 */
export async function scanFaces(db: Db, budgetMs: number, look: Look): Promise<{ off?: boolean; looked: number; faces: number; left: number }> {
  if (!(await getSettings(db))?.facesOn) return { off: true, looked: 0, faces: 0, left: 0 };
  await dropOldWaits(db);
  // A look that was cut off: when its faces were kept (they go in together), it ended after all;
  // else the photo is looked at again.
  const stuck = await db
    .select({ id: faceScans.memoryId, at: faceScans.createdAt })
    .from(faceScans)
    .where(and(eq(faceScans.faces, -1), lt(faceScans.createdAt, new Date(Date.now() - STUCK_MS))));
  for (const claim of stuck) {
    const [kept] = await db
      .select({ n: count() })
      .from(faces)
      .where(and(eq(faces.memoryId, claim.id), isNotNull(faces.pattern), gte(faces.createdAt, claim.at)));
    const n = Number(kept?.n ?? 0);
    if (n > 0) await db.update(faceScans).set({ faces: n, error: null }).where(eq(faceScans.memoryId, claim.id));
    else await db.delete(faceScans).where(and(eq(faceScans.memoryId, claim.id), eq(faceScans.faces, -1)));
  }
  const start = Date.now();
  let looked = 0;
  let found = 0;
  outer: while (Date.now() - start < budgetMs) {
    const batch = await nextPhotos(db, 6);
    if (batch.length === 0) break;
    for (const photo of batch) {
      if (Date.now() - start >= budgetMs) break outer;
      const claimed = await db.insert(faceScans).values({ memoryId: photo.id, faces: -1 }).onConflictDoNothing().returning({ id: faceScans.memoryId });
      if (claimed.length === 0) continue;
      const began = Date.now();
      try {
        const bytes = await bytesOf(photo.fullPath);
        const seen = bytes ? await look(bytes) : [];
        const n = seen.length ? await keepFound(db, photo.id, seen) : 0;
        await db.update(faceScans).set({ faces: n, ms: Date.now() - began, error: bytes ? null : "missing" }).where(eq(faceScans.memoryId, photo.id));
        found += seen.length;
      } catch (error) {
        const reason = error instanceof Error ? error.message.slice(0, 200) : "error";
        await db.update(faceScans).set({ faces: 0, ms: Date.now() - began, error: reason }).where(eq(faceScans.memoryId, photo.id));
      }
      looked += 1;
    }
  }
  const [left] = await db
    .select({ n: count() })
    .from(memories)
    .leftJoin(faceScans, eq(faceScans.memoryId, memories.id))
    .where(and(isPhoto, isNull(faceScans.memoryId)));
  return { looked, faces: found, left: Number(left?.n ?? 0) };
}

export type FaceProgress = { photos: number; looked: number; faces: number; failed: number; msEach: number };

/** How far the looking has come: photos looked at (also those with no face), of all photos. */
export async function faceProgress(db: Db): Promise<FaceProgress> {
  const [photos] = await db.select({ n: count() }).from(memories).where(isPhoto);
  const [scans] = await db
    .select({ n: count(), failed: sql<number>`count(*) filter (where ${faceScans.error} is not null)`, ms: sql<number>`coalesce(avg(${faceScans.ms}), 0)` })
    .from(faceScans)
    .innerJoin(memories, eq(memories.id, faceScans.memoryId))
    .where(and(isPhoto, gte(faceScans.faces, 0)));
  const [found] = await db.select({ n: count() }).from(faces).where(isNotNull(faces.pattern));
  return { photos: Number(photos?.n ?? 0), looked: Number(scans?.n ?? 0), faces: Number(found?.n ?? 0), failed: Number(scans?.failed ?? 0), msEach: Math.round(Number(scans?.ms ?? 0)) };
}

/**
 * The faces named by hand for each person who may be found (not those the site named by itself and
 * nobody checked, and none of anyone who asked not to be found), the latest KNOWN_EACH of each.
 */
export async function knownFaces(db: Db): Promise<Map<string, Float32Array[]>> {
  const byHand = and(isNotNull(faces.personId), eq(faces.auto, false), isNotNull(faces.pattern), eq(people.faceOptOut, false));
  const counts = await db.select({ personId: faces.personId, n: count() }).from(faces).innerJoin(people, eq(people.id, faces.personId)).where(byHand).groupBy(faces.personId);
  const known = new Map<string, Float32Array[]>();
  for (const { personId } of counts) {
    if (!personId) continue;
    const rows = await db
      .select({ pattern: faces.pattern })
      .from(faces)
      .innerJoin(people, eq(people.id, faces.personId))
      .where(and(byHand, eq(faces.personId, personId)))
      .orderBy(desc(faces.createdAt), asc(faces.id))
      .limit(KNOWN_EACH);
    const patterns = rows.flatMap((row) => {
      const pattern = row.pattern ? decodePattern(row.pattern) : null;
      return pattern?.length ? [pattern] : [];
    });
    if (patterns.length) known.set(personId, patterns);
  }
  return known;
}

/** Faces off for the place: every face, pattern and answer goes, the first model's kept ones and the waiting ones too. */
export async function deleteAllFaces(db: Db): Promise<void> {
  await db.delete(facesNot);
  await db.delete(faces);
  await db.delete(faceScans);
  await db.delete(faceWaits);
  await db.delete(facesNotFirst);
  await db.delete(facesFirst);
  await db.delete(faceScansFirst);
  await db.delete(faceTrials);
  await db.delete(faceTrialScans);
  // The pictures the site cut around faces go too; one picked by hand stays (lib/portrait.ts).
  await dropPortraits(db);
}

/**
 * Someone asked not to be found: the faces named as them go, with what was learned from them (the
 * first model's kept ones too). "Who's in it" stays, since people said so.
 */
export async function forgetFacesOf(db: Db, personId: string): Promise<void> {
  await db.delete(faces).where(eq(faces.personId, personId));
  await db.delete(facesNot).where(eq(facesNot.personId, personId));
  await db.delete(facesFirst).where(eq(facesFirst.personId, personId));
  await db.delete(facesNotFirst).where(eq(facesNotFirst.personId, personId));
  await dropPortraits(db, personId);
}

/** The faces found on some photos being added, for the one adding them (app/api/faces/look). */
export async function waitingFaces(db: Db, uploadIds: string[], memberId: string) {
  if (!uploadIds.length) return [];
  return db
    .select({ id: faceWaits.id, uploadId: faceWaits.uploadId, box: faceWaits.box, points: faceWaits.points, score: faceWaits.score, pattern: faceWaits.pattern })
    .from(faceWaits)
    .where(and(inArray(faceWaits.uploadId, uploadIds), eq(faceWaits.memberId, memberId)))
    .orderBy(asc(faceWaits.uploadId), asc(faceWaits.id));
}
