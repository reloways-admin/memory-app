"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { reachOf, requireArchive, visibleWhere } from "@/lib/calm-access";
import { getDb } from "@/lib/db/client";
import { memories, memoryPeople, people, peopleKeptIn, peopleNotIn } from "@/lib/db/schema";
import { and, eq, inArray } from "drizzle-orm";
import { getSettings } from "@/lib/memories";
import { notInByHand } from "@/lib/face-fix";

const ID = /^[a-z0-9]{8,20}$/;

/**
 * Finding someone's photos (app/people/[id]/find): those a member tapped get that person (or
 * animal); the others looked at are remembered as "not them", so they aren't offered again.
 * Adding someone to a photo is like filling in what's missing: any member may.
 */
export async function markInPhotos(personId: unknown, inIds: unknown, outIds: unknown): Promise<{ ok: boolean; added: number }> {
  const viewer = await requireArchive();
  const parsed = z
    .object({ personId: z.string().regex(ID), inIds: z.array(z.string().regex(ID)).max(500), outIds: z.array(z.string().regex(ID)).max(500) })
    .safeParse({ personId, inIds, outIds });
  if (!parsed.success) return { ok: false, added: 0 };
  const db = await getDb();
  const person = (await db.select({ id: people.id }).from(people).where(eq(people.id, parsed.data.personId)).limit(1))[0];
  if (!person) return { ok: false, added: 0 };
  // Only photos that are here and they may see (a photo deleted or hidden meanwhile is left alone).
  const all = [...parsed.data.inIds, ...parsed.data.outIds];
  const seen = all.length ? visibleWhere(await reachOf(db, await getSettings(db), viewer)) : undefined;
  const here = new Set(all.length ? (await db.select({ id: memories.id }).from(memories).where(and(inArray(memories.id, all), seen))).map((row) => row.id) : []);
  const tapped = parsed.data.inIds.filter((id) => here.has(id));
  const left = parsed.data.outIds.filter((id) => here.has(id) && !tapped.includes(id));
  if (tapped.length) await db.insert(memoryPeople).values(tapped.map((memoryId) => ({ memoryId, personId: person.id }))).onConflictDoNothing();
  // Added by hand: they stay though no face of theirs is named there (from behind, far, a dog), and a
  // face there with no name is asked about on "Who's in the photo?" with them first (lib/face-fix.ts).
  if (tapped.length) {
    await db.insert(peopleKeptIn).values(tapped.map((memoryId) => ({ memoryId, personId: person.id }))).onConflictDoNothing();
    // Back in by hand: whatever said they weren't there is gone.
    await db.delete(peopleNotIn).where(and(eq(peopleNotIn.personId, person.id), inArray(peopleNotIn.memoryId, tapped)));
  }
  if (left.length) await notInByHand(db, left.map((memoryId) => ({ memoryId, personId: person.id })));
  revalidatePath(`/people/${person.id}`);
  revalidatePath("/", "layout");
  return { ok: true, added: tapped.length };
}
