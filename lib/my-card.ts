import { and, eq, isNull, or, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { members, people } from "@/lib/db/schema";
import { newId } from "@/lib/ids";

/**
 * Every member can have their own card on the People page (members.personId), with how they knew
 * the person remembered ("granddaughter", "friend from school"). They say it themselves: at the
 * first visit (a card on the home page, components/MyRelation.tsx) or anytime in My settings.
 * Someone already added by others ("Lena") can say "this is me" instead of getting a second card.
 */
export type CardRow = { id: string; name: string; relation: string | null };
export type MyCard = { asked: boolean; person: CardRow | null; candidates: CardRow[] };

export async function myCard(db: Db, memberId: string, memberName: string): Promise<MyCard> {
  const me = (await db.select({ personId: members.personId, askedAt: members.relationAskedAt }).from(members).where(eq(members.id, memberId)).limit(1))[0];
  if (me?.personId) {
    const person = (await db.select({ id: people.id, name: people.name, relation: people.relation }).from(people).where(eq(people.id, me.personId)).limit(1))[0];
    // A card made when I was invited still asks me once, with its words filled in.
    if (person) return { asked: !!me.askedAt, person, candidates: [] };
  }
  return { asked: !!me?.askedAt, person: null, candidates: await unclaimedWithName(db, memberName) };
}

/** Cards with my name (or my first name) that no member has said is them yet. */
export async function unclaimedWithName(db: Db, memberName: string): Promise<CardRow[]> {
  const full = memberName.trim().toLowerCase();
  const first = full.split(/\s+/)[0] ?? "";
  if (!first) return [];
  return db
    .select({ id: people.id, name: people.name, relation: people.relation })
    .from(people)
    .leftJoin(members, eq(members.personId, people.id))
    .where(
      and(
        isNull(members.id),
        or(sql`lower(${people.name}) = ${full}`, sql`lower(${people.name}) = ${first}`, sql`split_part(lower(${people.name}), ' ', 1) = ${first}`),
      ),
    )
    .limit(3);
}

/** Whether a card is free to be claimed: it exists and no member is linked to it. */
export async function isUnclaimed(db: Db, personId: string): Promise<boolean> {
  const rows = await db
    .select({ id: people.id, member: members.id })
    .from(people)
    .leftJoin(members, eq(members.personId, people.id))
    .where(eq(people.id, personId))
    .limit(1);
  return !!rows[0] && rows[0].member === null;
}

/**
 * An admin who invites someone may say who they are ("sister"): the new member gets a card with it
 * right away. A card already here with exactly that name, claimed by nobody, becomes theirs rather
 * than a second one. They still see the question at their first visit, with these words filled in.
 */
export async function cardForInvitee(db: Db, memberId: string, name: string, relation: string, createdBy: string): Promise<string> {
  const same = await db
    .select({ id: people.id })
    .from(people)
    .leftJoin(members, eq(members.personId, people.id))
    .where(and(isNull(members.id), sql`lower(${people.name}) = ${name.trim().toLowerCase()}`))
    .limit(1);
  let personId = same[0]?.id;
  if (personId) {
    await db.update(people).set({ relation }).where(eq(people.id, personId));
  } else {
    personId = newId();
    await db.insert(people).values({ id: personId, name: name.trim(), relation, createdBy });
  }
  await db.update(members).set({ personId }).where(eq(members.id, memberId));
  return personId;
}
