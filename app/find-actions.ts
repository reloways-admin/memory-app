"use server";

import { revalidatePath } from "next/cache";
import { z } from "zod";
import { requireMember } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { memories, memoryPeople, people, peopleNotIn } from "@/lib/db/schema";
import { eq, inArray } from "drizzle-orm";

const ID = /^[a-z0-9]{8,20}$/;

/**
 * Finding someone's photos (app/people/[id]/find): those a member tapped get that person (or
 * animal); the others looked at are remembered as "not them", so they aren't offered again.
 * Adding someone to a photo is like filling in what's missing: any member may.
 */
export async function markInPhotos(personId: unknown, inIds: unknown, outIds: unknown): Promise<{ ok: boolean; added: number }> {
  await requireMember();
  const parsed = z
    .object({ personId: z.string().regex(ID), inIds: z.array(z.string().regex(ID)).max(500), outIds: z.array(z.string().regex(ID)).max(500) })
    .safeParse({ personId, inIds, outIds });
  if (!parsed.success) return { ok: false, added: 0 };
  const db = await getDb();
  const person = (await db.select({ id: people.id }).from(people).where(eq(people.id, parsed.data.personId)).limit(1))[0];
  if (!person) return { ok: false, added: 0 };
  // Only photos that are here (a photo deleted meanwhile is left alone).
  const all = [...parsed.data.inIds, ...parsed.data.outIds];
  const here = new Set(all.length ? (await db.select({ id: memories.id }).from(memories).where(inArray(memories.id, all))).map((row) => row.id) : []);
  const tapped = parsed.data.inIds.filter((id) => here.has(id));
  const left = parsed.data.outIds.filter((id) => here.has(id) && !tapped.includes(id));
  if (tapped.length) await db.insert(memoryPeople).values(tapped.map((memoryId) => ({ memoryId, personId: person.id }))).onConflictDoNothing();
  if (left.length) await db.insert(peopleNotIn).values(left.map((memoryId) => ({ memoryId, personId: person.id }))).onConflictDoNothing();
  revalidatePath(`/people/${person.id}`);
  revalidatePath("/", "layout");
  return { ok: true, added: tapped.length };
}
