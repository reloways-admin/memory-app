import "server-only";
import { and, eq, inArray, ne, sql } from "drizzle-orm";
import type { Db } from "./db/client";
import { faces, facesFirst, facesNot, facesNotFirst, inbox, members, memoryPeople, people, peopleKeptIn, peopleMerged, peopleNotIn, settings } from "./db/schema";
import { forgetFacesOf } from "./face-job";

/**
 * Two cards of one person made one (an admin, app/actions.ts: mergePeople): the card that stays
 * gets everything of the other (its photos and memories, its faces and answers, its member, being
 * the person remembered, what waits to be reviewed), and the words it lacks. The other card goes
 * from the People page; it is kept as it was in people_merged, and its old link leads here.
 * Two cards that each belong to a member are two people, and are not made one.
 */

export type MergeResult = { ok: true } | { ok: false; reason: "same" | "missing" | "two-members" };

export async function mergePeople(db: Db, keepId: string, goneId: string, by: string | null): Promise<MergeResult> {
  if (keepId === goneId) return { ok: false, reason: "same" };
  const both = await db.select().from(people).where(inArray(people.id, [keepId, goneId]));
  const keep = both.find((row) => row.id === keepId);
  const gone = both.find((row) => row.id === goneId);
  if (!keep || !gone) return { ok: false, reason: "missing" };
  const linked = await db.select({ id: members.id, personId: members.personId }).from(members).where(inArray(members.personId, [keepId, goneId]));
  if (linked.some((row) => row.personId === keepId) && linked.some((row) => row.personId === goneId)) return { ok: false, reason: "two-members" };

  // Their member, and being the person remembered.
  await db.update(members).set({ personId: keepId }).where(eq(members.personId, goneId));
  await db.update(settings).set({ subjectPersonId: keepId }).where(eq(settings.subjectPersonId, goneId));

  // "Who's in it": every memory of either. Where one was said not to be in a memory the other is in,
  // "Who's in it" wins.
  await db.execute(sql`insert into ${memoryPeople} (memory_id, person_id) select memory_id, ${keepId} from ${memoryPeople} where person_id = ${goneId} on conflict do nothing`);
  await db.delete(memoryPeople).where(eq(memoryPeople.personId, goneId));
  const theirMemories = db.select({ id: memoryPeople.memoryId }).from(memoryPeople).where(eq(memoryPeople.personId, keepId));
  await db.execute(sql`insert into ${peopleNotIn} (memory_id, person_id) select memory_id, ${keepId} from ${peopleNotIn} where person_id = ${goneId} on conflict do nothing`);
  await db.delete(peopleNotIn).where(eq(peopleNotIn.personId, goneId));
  await db.delete(peopleNotIn).where(and(eq(peopleNotIn.personId, keepId), inArray(peopleNotIn.memoryId, theirMemories)));
  await db.execute(sql`insert into ${peopleKeptIn} (memory_id, person_id) select memory_id, ${keepId} from ${peopleKeptIn} where person_id = ${goneId} on conflict do nothing`);

  // Their faces, and the faces said not to be them (but never a face that is theirs now).
  await db.update(faces).set({ personId: keepId }).where(eq(faces.personId, goneId));
  await db.update(facesFirst).set({ personId: keepId }).where(eq(facesFirst.personId, goneId));
  const named = db.select({ id: faces.id }).from(faces).where(eq(faces.personId, keepId));
  await db.execute(sql`insert into ${facesNot} (face_id, person_id) select face_id, ${keepId} from ${facesNot} where person_id = ${goneId} on conflict do nothing`);
  await db.delete(facesNot).where(eq(facesNot.personId, goneId));
  await db.delete(facesNot).where(and(eq(facesNot.personId, keepId), inArray(facesNot.faceId, named)));
  const namedFirst = db.select({ id: facesFirst.id }).from(facesFirst).where(eq(facesFirst.personId, keepId));
  await db.execute(sql`insert into ${facesNotFirst} (face_id, person_id) select face_id, ${keepId} from ${facesNotFirst} where person_id = ${goneId} on conflict do nothing`);
  await db.delete(facesNotFirst).where(eq(facesNotFirst.personId, goneId));
  await db.delete(facesNotFirst).where(and(eq(facesNotFirst.personId, keepId), inArray(facesNotFirst.faceId, namedFirst)));

  // Photos waiting to be reviewed with the other chosen.
  const waiting = await db.select({ id: inbox.id, personIds: inbox.personIds }).from(inbox).where(sql`${inbox.personIds} @> ${JSON.stringify([goneId])}::jsonb`);
  for (const row of waiting) {
    const next = [...new Set(row.personIds.map((id) => (id === goneId ? keepId : id)))];
    await db.update(inbox).set({ personIds: next }).where(eq(inbox.id, row.id));
  }

  // The words the staying card lacks; and someone who asked not to be found stays so.
  const names = { ...gone.names, ...Object.fromEntries(Object.entries(keep.names).filter(([, value]) => value?.trim())) };
  const optOut = keep.faceOptOut || gone.faceOptOut;
  await db
    .update(people)
    .set({ names, relation: keep.relation?.trim() ? keep.relation : gone.relation, about: keep.about?.trim() ? keep.about : gone.about, faceOptOut: optOut })
    .where(eq(people.id, keepId));
  if (optOut) await forgetFacesOf(db, keepId);

  // The other card is kept as it was, then goes (what still points at it goes with it).
  await db
    .insert(peopleMerged)
    .values({ id: gone.id, intoId: keepId, name: gone.name, names: gone.names, relation: gone.relation, about: gone.about, mergedBy: by })
    .onConflictDoNothing();
  // A card that went into the other before now leads to the staying one.
  await db.update(peopleMerged).set({ intoId: keepId }).where(eq(peopleMerged.intoId, goneId));
  await db.delete(people).where(eq(people.id, goneId));
  return { ok: true };
}

/** Where an old link to a card that went into another leads (null: nowhere). */
export async function mergedInto(db: Db, id: string): Promise<string | null> {
  const row = (await db.select({ intoId: peopleMerged.intoId }).from(peopleMerged).where(eq(peopleMerged.id, id)).limit(1))[0];
  return row?.intoId ?? null;
}

/** Cards that may be the same person as this one: the same name, or the same first name. Those of a member come with it. */
export async function likelySame(db: Db, personId: string): Promise<string[]> {
  const me = (await db.select({ name: people.name }).from(people).where(eq(people.id, personId)).limit(1))[0];
  const first = me?.name.trim().toLowerCase().split(/\s+/)[0];
  if (!first) return [];
  const rows = await db
    .select({ id: people.id })
    .from(people)
    .where(and(ne(people.id, personId), sql`split_part(lower(trim(${people.name})), ' ', 1) = ${first}`));
  return rows.map((row) => row.id);
}
