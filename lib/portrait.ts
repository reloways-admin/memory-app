import "server-only";
import { and, asc, eq, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import type { Db } from "./db/client";
import { faces, memories, people } from "./db/schema";
import { portraitQuality, portraitSquare, type FaceBox } from "./faces";
import { newId } from "./ids";
import { SHOWN } from "./memories";
import { deleteMedia, readMedia, saveMedia } from "./storage";

/**
 * Each person's picture (people.portrait): a square close-up cut from one photo, so the People page
 * and their name show their face rather than a whole photo with others in it. The site picks it by
 * itself, after each pass over the faces (lib/face-sweep.ts): their clearest face looking straight
 * ahead and upright (lib/faces.ts: portraitQuality), from the faces named for them. Or someone picks
 * the photo by hand (app/actions.ts: choosePortrait): cut around their face there when it is known,
 * else from the middle; a picture picked by hand is never replaced by the site.
 */

/** The picture's side, in pixels. */
const SIZE = 480;

async function bytesOf(file: string): Promise<Buffer | null> {
  const media = await readMedia(file);
  if (!media || media === "unsatisfiable") return null;
  return Buffer.isBuffer(media.body) ? media.body : Buffer.from(await new Response(media.body as ReadableStream).arrayBuffer());
}

/** Cuts a person's picture from a photo (around `box`, or the middle) and keeps it, the old one going. */
export async function cutPortrait(db: Db, personId: string, memoryId: string, box: FaceBox | null, faceId: string | null, manual: boolean): Promise<boolean> {
  const memory = (await db.select({ full: memories.fullPath }).from(memories).where(eq(memories.id, memoryId)).limit(1))[0];
  if (!memory?.full) return false;
  const bytes = await bytesOf(memory.full);
  if (!bytes) return false;
  const sharp = (await import("sharp")).default;
  // Turned the way the camera held it, as the faces were found on it (lib/face-server.ts).
  const upright = await sharp(bytes).rotate().toBuffer({ resolveWithObject: true });
  const square = portraitSquare(box, upright.info.width, upright.info.height);
  const picture = await sharp(upright.data)
    .extract({ left: square.left, top: square.top, width: square.side, height: square.side })
    .resize(SIZE, SIZE)
    .jpeg({ quality: 85, mozjpeg: true })
    .toBuffer();
  const path = `m/${personId}/portrait-${newId().slice(0, 10)}.jpg`;
  await saveMedia(path, picture.buffer.slice(picture.byteOffset, picture.byteOffset + picture.byteLength) as ArrayBuffer);
  const before = (await db.select({ portrait: people.portrait }).from(people).where(eq(people.id, personId)).limit(1))[0];
  await db.update(people).set({ portrait: path, portraitFrom: memoryId, portraitFaceId: faceId, portraitManual: manual }).where(eq(people.id, personId));
  if (before?.portrait && before.portrait !== path) await deleteMedia([before.portrait]).catch(() => undefined);
  return true;
}

/** A photo the whole family may see: shown, not personal, not kept for a few. */
const forEveryone = and(
  SHOWN,
  eq(memories.kind, "photo"),
  or(isNull(memories.calm), ne(memories.calm, "personal")),
  sql`coalesce(cardinality(${memories.onlyFor}), 0) = 0`,
);

/** A person's best face for their picture, among the faces named for them (by hand counts more), or null. */
export async function bestPortraitFace(db: Db, personId: string): Promise<{ faceId: string; memoryId: string; box: FaceBox; quality: number } | null> {
  const rows = await db
    .select({ id: faces.id, memoryId: faces.memoryId, box: faces.box, points: faces.points, score: faces.score, auto: faces.auto, width: memories.width, height: memories.height })
    .from(faces)
    .innerJoin(memories, eq(memories.id, faces.memoryId))
    .where(and(eq(faces.personId, personId), isNotNull(faces.points), forEveryone))
    .orderBy(asc(faces.id));
  let best: { faceId: string; memoryId: string; box: FaceBox; quality: number } | null = null;
  for (const row of rows) {
    const quality = portraitQuality(row, row.width ?? 1200, row.height ?? 900) * (row.auto ? 0.85 : 1);
    if (quality > 0 && (!best || quality > best.quality)) best = { faceId: row.id, memoryId: row.memoryId, box: row.box, quality };
  }
  return best;
}

/** New pictures for everyone whose best face changed (never one picked by hand). Returns how many were cut. */
export async function refreshPortraits(db: Db): Promise<number> {
  const named = db.selectDistinct({ id: faces.personId }).from(faces).where(and(isNotNull(faces.personId), isNotNull(faces.points)));
  const list = await db
    .select({ id: people.id, faceId: people.portraitFaceId })
    .from(people)
    .where(and(eq(people.portraitManual, false), eq(people.faceOptOut, false), sql`${people.id} in (${named})`));
  let made = 0;
  for (const person of list) {
    const best = await bestPortraitFace(db, person.id);
    if (!best || best.faceId === person.faceId) continue;
    if (await cutPortrait(db, person.id, best.memoryId, best.box, best.faceId, false)) made += 1;
  }
  return made;
}

/** A photo picked by hand for someone's picture: cut around their face there when it is known, else from the middle. */
export async function choosePortraitPhoto(db: Db, personId: string, memoryId: string): Promise<boolean> {
  const theirs = await db
    .select({ id: faces.id, box: faces.box, points: faces.points, score: faces.score, width: memories.width, height: memories.height })
    .from(faces)
    .innerJoin(memories, eq(memories.id, faces.memoryId))
    .where(and(eq(faces.memoryId, memoryId), eq(faces.personId, personId)));
  // Their clearest face on it; any face of theirs when none looks straight ahead.
  const face = [...theirs].sort((a, b) => portraitQuality(b, b.width ?? 1200, b.height ?? 900) - portraitQuality(a, a.width ?? 1200, a.height ?? 900))[0];
  return cutPortrait(db, personId, memoryId, face?.box ?? null, face?.id ?? null, true);
}

/** Back to the site's own pick: the picture picked by hand goes, and the best face's is cut (or none). */
export async function portraitBackToSite(db: Db, personId: string): Promise<void> {
  await db.update(people).set({ portraitManual: false, portraitFaceId: null }).where(eq(people.id, personId));
  const best = await bestPortraitFace(db, personId);
  if (best) await cutPortrait(db, personId, best.memoryId, best.box, best.faceId, false);
  else await dropPortraits(db, personId);
}

/**
 * Pictures the site picked by itself go (someone asked not to be found, or faces were turned off for
 * the place): of one person, or of everyone. A picture picked by hand stays.
 */
export async function dropPortraits(db: Db, personId?: string): Promise<void> {
  const rows = await db
    .select({ id: people.id, portrait: people.portrait })
    .from(people)
    .where(and(isNotNull(people.portrait), eq(people.portraitManual, false), personId ? eq(people.id, personId) : undefined));
  if (!rows.length) return;
  for (const row of rows) await db.update(people).set({ portrait: null, portraitFrom: null, portraitFaceId: null }).where(eq(people.id, row.id));
  await deleteMedia(rows.map((row) => row.portrait)).catch(() => undefined);
}
