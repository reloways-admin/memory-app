import "server-only";
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, sql } from "drizzle-orm";
import type { Db } from "./db/client";
import { faceTrials, faceTrialScans, faces, memories, people } from "./db/schema";
import { decodePattern, encodePattern } from "./face-model";
import { compare, type Comparison, type NamedFace, type TrialFaceRow } from "./face-trial-eval";
import { newId } from "./ids";
import { getSettings } from "./memories";
import { readMedia } from "./storage";

/**
 * The quiet trial of the second face model (lib/face-model.ts), behind the scenes: a scheduled job
 * (app/api/news/faces) looks at the photos a few minutes at a time, those with faces named by hand
 * first, and keeps what it finds apart (face_trials). Nothing anyone sees changes. Only while faces
 * are on for the place; turning them off deletes these too (app/face-actions.ts).
 */

const isPhoto = and(eq(memories.kind, "photo"), isNotNull(memories.fullPath));

/** A photo whose look began but never ended (its job was stopped) is looked at again after this long. */
const STUCK_MS = 15 * 60 * 1000;

async function bytesOf(file: string): Promise<Buffer | null> {
  const media = await readMedia(file);
  if (!media || media === "unsatisfiable") return null;
  return Buffer.isBuffer(media.body) ? media.body : Buffer.from(await new Response(media.body as ReadableStream).arrayBuffer());
}

/** The next photos to look at: those with a face named by hand first, then the rest, oldest first. */
async function nextPhotos(db: Db, n: number): Promise<{ id: string; fullPath: string }[]> {
  const named = sql<boolean>`exists (select 1 from ${faces} where ${faces.memoryId} = ${memories.id} and ${faces.personId} is not null)`;
  const rows = await db
    .select({ id: memories.id, fullPath: memories.fullPath })
    .from(memories)
    .leftJoin(faceTrialScans, eq(faceTrialScans.memoryId, memories.id))
    .where(and(isPhoto, isNull(faceTrialScans.memoryId)))
    .orderBy(desc(named), asc(memories.id))
    .limit(n);
  return rows.flatMap((row) => (row.fullPath ? [{ id: row.id, fullPath: row.fullPath }] : []));
}

/**
 * Looks at photos until `budgetMs` has passed. Each photo is claimed first (a scan row with no
 * faces counted yet), so two jobs at once never look at the same one.
 */
export async function scanTrials(db: Db, budgetMs: number, look: (file: Buffer) => Promise<{ box: TrialFaceRow["box"]; points: number[]; score: number; pattern: Float32Array }[]>): Promise<{ off?: boolean; looked: number; faces: number; left: number }> {
  if (!(await getSettings(db))?.facesOn) return { off: true, looked: 0, faces: 0, left: 0 };
  // A look that was cut off (the job was stopped mid-photo) is tried again, without what it had kept.
  const stuck = await db
    .select({ id: faceTrialScans.memoryId })
    .from(faceTrialScans)
    .where(and(eq(faceTrialScans.faces, -1), sql`${faceTrialScans.createdAt} < now() - make_interval(secs => ${STUCK_MS / 1000})`));
  if (stuck.length) {
    const ids = stuck.map((row) => row.id);
    await db.delete(faceTrials).where(inArray(faceTrials.memoryId, ids));
    await db.delete(faceTrialScans).where(inArray(faceTrialScans.memoryId, ids));
  }
  const start = Date.now();
  let looked = 0;
  let found = 0;
  outer: while (Date.now() - start < budgetMs) {
    const batch = await nextPhotos(db, 6);
    if (batch.length === 0) break;
    for (const photo of batch) {
      if (Date.now() - start >= budgetMs) break outer;
      const claimed = await db.insert(faceTrialScans).values({ memoryId: photo.id, faces: -1 }).onConflictDoNothing().returning({ id: faceTrialScans.memoryId });
      if (claimed.length === 0) continue;
      const began = Date.now();
      try {
        const bytes = await bytesOf(photo.fullPath);
        const seen = bytes ? await look(bytes) : [];
        if (seen.length) {
          await db.insert(faceTrials).values(
            seen.map((face) => ({ id: newId(), memoryId: photo.id, box: face.box, points: face.points, score: face.score, pattern: encodePattern(face.pattern) })),
          );
        }
        await db.update(faceTrialScans).set({ faces: seen.length, ms: Date.now() - began, error: bytes ? null : "missing" }).where(eq(faceTrialScans.memoryId, photo.id));
        found += seen.length;
      } catch (error) {
        const reason = error instanceof Error ? error.message.slice(0, 200) : "error";
        await db.update(faceTrialScans).set({ faces: 0, ms: Date.now() - began, error: reason }).where(eq(faceTrialScans.memoryId, photo.id));
      }
      looked += 1;
    }
  }
  const [left] = await db
    .select({ n: count() })
    .from(memories)
    .leftJoin(faceTrialScans, eq(faceTrialScans.memoryId, memories.id))
    .where(and(isPhoto, isNull(faceTrialScans.memoryId)));
  return { looked, faces: found, left: Number(left?.n ?? 0) };
}

export type TrialProgress = { photos: number; looked: number; faces: number; failed: number; msEach: number };

/** How far the trial has come. */
export async function trialProgress(db: Db): Promise<TrialProgress> {
  const [photos] = await db.select({ n: count() }).from(memories).where(isPhoto);
  const [scans] = await db
    .select({ n: count(), failed: sql<number>`count(*) filter (where ${faceTrialScans.error} is not null)`, ms: sql<number>`coalesce(avg(${faceTrialScans.ms}), 0)` })
    .from(faceTrialScans)
    .where(sql`${faceTrialScans.faces} >= 0`);
  const [found] = await db.select({ n: count() }).from(faceTrials);
  return { photos: Number(photos?.n ?? 0), looked: Number(scans?.n ?? 0), faces: Number(found?.n ?? 0), failed: Number(scans?.failed ?? 0), msEach: Math.round(Number(scans?.ms ?? 0)) };
}

/**
 * Both models on the faces named by hand (not those the site marked by itself, and none of anyone
 * who asked not to be found), with the people's names for the table.
 */
export async function trialComparison(db: Db): Promise<Comparison & { names: Record<string, string> }> {
  const named = await db
    .select({ memoryId: faces.memoryId, personId: faces.personId, box: faces.box, pattern: faces.pattern, score: faces.score, name: people.name })
    .from(faces)
    .innerJoin(people, eq(people.id, faces.personId))
    .innerJoin(faceTrialScans, eq(faceTrialScans.memoryId, faces.memoryId))
    .where(and(isNotNull(faces.personId), eq(faces.auto, false), eq(people.faceOptOut, false)));
  const photos = [...new Set(named.map((row) => row.memoryId))];
  const trialRows: TrialFaceRow[] = [];
  for (let at = 0; at < photos.length; at += 500) {
    const rows = await db
      .select({ memoryId: faceTrials.memoryId, box: faceTrials.box, score: faceTrials.score, pattern: faceTrials.pattern })
      .from(faceTrials)
      .where(inArray(faceTrials.memoryId, photos.slice(at, at + 500)));
    for (const row of rows) {
      const pattern = decodePattern(row.pattern);
      if (pattern.length) trialRows.push({ memoryId: row.memoryId, box: row.box, score: row.score, pattern });
    }
  }
  const namedFaces: NamedFace[] = named.map((row) => ({ memoryId: row.memoryId, personId: row.personId!, box: row.box, pattern: row.pattern, score: row.score }));
  const names: Record<string, string> = {};
  for (const row of named) names[row.personId!] = row.name;
  return { ...compare(namedFaces, trialRows), names };
}

/** Faces off for the place: the trial's faces go too. */
export async function deleteTrials(db: Db): Promise<void> {
  await db.delete(faceTrials);
  await db.delete(faceTrialScans);
}

/**
 * Someone asked not to be found: the trial's faces at the spots where their face was named go
 * too, before those names are deleted (app/face-actions.ts: setFaceOptOut).
 */
export async function forgetTrialFacesOf(db: Db, personId: string): Promise<void> {
  const theirs = await db.select({ memoryId: faces.memoryId, box: faces.box }).from(faces).where(eq(faces.personId, personId));
  if (theirs.length === 0) return;
  const { iou } = await import("./face-model");
  const photos = [...new Set(theirs.map((face) => face.memoryId))];
  for (let at = 0; at < photos.length; at += 500) {
    const rows = await db.select({ id: faceTrials.id, memoryId: faceTrials.memoryId, box: faceTrials.box }).from(faceTrials).where(inArray(faceTrials.memoryId, photos.slice(at, at + 500)));
    const gone = rows.filter((row) => theirs.some((face) => face.memoryId === row.memoryId && iou(face.box, row.box) >= 0.3)).map((row) => row.id);
    for (let i = 0; i < gone.length; i += 500) await db.delete(faceTrials).where(inArray(faceTrials.id, gone.slice(i, i + 500)));
  }
}
