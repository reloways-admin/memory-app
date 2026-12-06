import "server-only";
import { and, eq, inArray } from "drizzle-orm";
import type { Db } from "./db/client";
import { faceScans, faces, facesNot, faceWaits, memoryPeople, people } from "./db/schema";
import { decodePattern, encodePattern } from "./face-model";
import { bytesOf, waitingFaces, type Look } from "./face-job";
import { recognise, type FaceBox } from "./faces";
import { newId } from "./ids";

/**
 * Faces while photos are being added (components/add/PhotoUploader.tsx): each photo goes up as soon
 * as it is ready, and this site's server looks at it at once (app/api/faces/look). What it finds
 * waits for the one adding the photos (face_waits) and comes back as boxes and names only: who it is
 * sure of, filled in, and who it would ask about. Once the photos are saved, the faces become the
 * photo's faces with what was answered (keepWaiting); faces never saved go after two days
 * (lib/face-job.ts: dropOldWaits).
 */

export type LookFace = { id: string; box: FaceBox; sure: string | null; ask: string | null };
export type LookResult = { id: string; faces: LookFace[] | null };

/**
 * Looks at photos just uploaded for a member (none already saved as memories): each once, what is
 * found kept for them, and who each face is as far as the site can tell. A photo not uploaded (yet)
 * comes back with no faces (null).
 */
export async function lookAtUploads(db: Db, memberId: string, ids: string[], look: Look, known: Map<string, Float32Array[]>): Promise<LookResult[]> {
  const out: LookResult[] = [];
  const had = await waitingFaces(db, ids, memberId);
  for (const id of ids) {
    const mine = had.filter((face) => face.uploadId === id);
    let found = mine.filter((face) => face.pattern !== "").map((face) => ({ id: face.id, box: face.box, score: face.score, pattern: decodePattern(face.pattern) }));
    // Looked at already (the page asked twice): the same faces again.
    if (mine.length === 0) {
      const bytes = await bytesOf(`m/${id}/full.jpg`);
      if (!bytes) {
        out.push({ id, faces: null });
        continue;
      }
      const seen = await look(bytes);
      const rows = seen.map((face) => ({ id: newId(), uploadId: id, memberId, box: face.box, points: face.points, score: face.score, pattern: encodePattern(face.pattern) }));
      // A photo with no face is kept as looked at too: a row with no pattern stands for it (noneRow).
      await db.insert(faceWaits).values(rows.length ? rows : [noneRow(id, memberId)]);
      found = rows.map((row, index) => ({ id: row.id, box: row.box, score: row.score, pattern: seen[index].pattern }));
    }
    // Left to right, the same order every time.
    found.sort((a, b) => a.box.x - b.box.x || a.box.y - b.box.y);
    const who = recognise(found, known);
    out.push({ id, faces: found.map((face, index) => ({ id: face.id, box: face.box, sure: who[index].sure, ask: who[index].ask })) });
  }
  return out;
}

/** The row that says a photo being added was looked at and has no face. */
function noneRow(uploadId: string, memberId: string) {
  return { id: newId(), uploadId, memberId, box: { x: 0, y: 0, w: 0, h: 0 }, points: [], score: 0, pattern: "" };
}

/** What the one adding a photo said about a face found on it. */
export type FaceAnswer = {
  /** The waiting face (LookFace.id). */
  id: string;
  personId: string;
  /** "sure": the site filled them in and they were kept; "yes" or "no": the answer to a question. */
  how: "sure" | "yes" | "no";
  /** Whether this face is what put them in the photo's "Who's in it" (not chosen there by hand too). */
  addedWho: boolean;
};

/**
 * A photo was saved (app/actions.ts: createPhotoMemories): its waiting faces become its faces, named
 * as answered (a kept "sure" as named by the site, not checked yet; a yes as named by hand), and a
 * "no" is remembered so that face isn't suggested for them again. The photo counts as looked at.
 * Nothing when it was never looked at: the scheduled job looks at it later.
 */
export async function keepWaiting(db: Db, memoryId: string, memberId: string, answers: FaceAnswer[], findable: Set<string>): Promise<void> {
  const waiting = await waitingFaces(db, [memoryId], memberId);
  if (!waiting.length) return;
  const real = waiting.filter((face) => face.pattern !== "");
  const byFace = new Map(answers.filter((answer) => findable.has(answer.personId)).map((answer) => [answer.id, answer]));
  // A person is named on one face of a photo at most.
  const named = new Set<string>();
  const rows = real.map((face) => {
    const answer = byFace.get(face.id);
    const name = answer && answer.how !== "no" && !named.has(answer.personId) ? answer : null;
    if (name) named.add(name.personId);
    return {
      id: face.id,
      memoryId,
      box: face.box,
      points: face.points,
      score: face.score,
      pattern: face.pattern,
      personId: name?.personId ?? null,
      namedBy: name ? memberId : null,
      auto: name?.how === "sure",
      addedWho: name ? name.addedWho : null,
    };
  });
  if (rows.length) await db.insert(faces).values(rows).onConflictDoNothing();
  // Whoever is named on a face is in "Who's in it".
  if (named.size) await db.insert(memoryPeople).values([...named].map((personId) => ({ memoryId, personId }))).onConflictDoNothing();
  const no = answers.filter((answer) => answer.how === "no" && real.some((face) => face.id === answer.id) && findable.has(answer.personId));
  if (no.length) await db.insert(facesNot).values(no.map((answer) => ({ faceId: answer.id, personId: answer.personId }))).onConflictDoNothing();
  await db.insert(faceScans).values({ memoryId, faces: rows.length }).onConflictDoNothing();
  await db.delete(faceWaits).where(and(eq(faceWaits.memberId, memberId), eq(faceWaits.uploadId, memoryId)));
}

/** The people who may be found by their faces, of some ids (none who asked not to be). */
export async function findableOf(db: Db, ids: string[]): Promise<Set<string>> {
  if (!ids.length) return new Set();
  const rows = await db.select({ id: people.id }).from(people).where(and(inArray(people.id, ids), eq(people.faceOptOut, false)));
  return new Set(rows.map((row) => row.id));
}

/** A photo taken off the page before it was saved: what was found on it goes. */
export async function dropWaiting(db: Db, uploadIds: string[], memberId: string): Promise<void> {
  if (!uploadIds.length) return;
  await db.delete(faceWaits).where(and(eq(faceWaits.memberId, memberId), inArray(faceWaits.uploadId, uploadIds)));
}
