import { inArray } from "drizzle-orm";
import { NextResponse } from "next/server";
import { z } from "zod";
import { currentMember } from "@/lib/auth";
import { reachOf } from "@/lib/calm-access";
import { getDb } from "@/lib/db/client";
import { people } from "@/lib/db/schema";
import { isPublicDemo } from "@/lib/demo";
import { knownFaces } from "@/lib/face-job";
import { lookAtUploads } from "@/lib/face-look";
import { FACES_TO_LEARN, LOOK_AT_ONCE } from "@/lib/faces";
import { freshIds } from "@/lib/media-access";
import { getSettings } from "@/lib/memories";

/**
 * Who is in the photos being added (lib/face-look.ts, components/add/PhotoUploader.tsx): the page
 * sends the ids of photos it has just uploaded, and this site's server looks at them for faces. Only
 * members who see the whole place, only while faces are on, never for photos already saved. The
 * photos are read from the store; only boxes and names come back.
 */
export const maxDuration = 60;

/** The faces named by hand, kept a minute between looks: a page adding many photos asks many times. */
let cache: { at: number; known: Map<string, Float32Array[]> } | null = null;
const CACHE_MS = 60_000;

const ID = /^[a-z0-9]{8,20}$/;

export async function POST(request: Request) {
  if (isPublicDemo()) return NextResponse.json({ ok: false }, { status: 403 });
  const viewer = await currentMember();
  if (!viewer) return NextResponse.json({ ok: false }, { status: 401 });
  const parsed = z
    .object({ ids: z.array(z.string().regex(ID)).min(1).max(LOOK_AT_ONCE) })
    .safeParse(await request.json().catch(() => null));
  if (!parsed.success) return NextResponse.json({ ok: false }, { status: 400 });
  const db = await getDb();
  const place = await getSettings(db);
  // Faces off, or a member who sees only the selection: photos are added as before, without faces.
  if (!place?.facesOn || (await reachOf(db, place, viewer)).closed) return NextResponse.json({ ok: true, off: true, photos: [], names: {}, known: [] });
  // Never a photo already saved, or anyone's other files.
  const ids = [];
  for (const id of new Set(parsed.data.ids)) if (await freshIds(db, [id])) ids.push(id);
  if (!cache || Date.now() - cache.at > CACHE_MS) cache = { at: Date.now(), known: await knownFaces(db) };
  const { facesIn } = await import("@/lib/face-server");
  const photos = await lookAtUploads(db, viewer.id, ids, facesIn, cache.known);
  const who = [...new Set(photos.flatMap((photo) => (photo.faces ?? []).flatMap((face) => [face.sure, face.ask]).filter((id): id is string => !!id)))];
  const names = who.length ? Object.fromEntries((await db.select({ id: people.id, name: people.name }).from(people).where(inArray(people.id, who))).map((row) => [row.id, row.name])) : {};
  // Who the site can tell by face at all: for them, "not found on this photo" means something.
  const known = [...cache.known.entries()].filter(([, list]) => list.length >= FACES_TO_LEARN).map(([id]) => id);
  return NextResponse.json({ ok: true, photos, names, known });
}
