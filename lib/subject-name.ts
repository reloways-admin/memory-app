import { eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { people, settings } from "@/lib/db/schema";
import type { Lang } from "@/lib/dates";

/**
 * The name of the person remembered lives in one place for the family: Manage → About (the
 * place's name in each language). Their card on the People page (settings.subjectPersonId) shows
 * the same name, so a change in either place changes both. Only admins change it.
 */
type Names = Partial<Record<Lang, string>>;

const clean = (names: Names): Names => Object.fromEntries(Object.entries(names).map(([code, value]) => [code, value?.trim() ?? ""]).filter(([, value]) => value)) as Names;

/** After Manage → About was saved: the card of the person remembered takes the same names. */
export async function nameSubjectCard(db: Db, name: string, names: Names): Promise<void> {
  const place = (await db.select({ subject: settings.subjectPersonId }).from(settings).where(eq(settings.id, 1)).limit(1))[0];
  if (!place?.subject) return;
  await db.update(people).set({ name, names: clean(names) }).where(eq(people.id, place.subject));
}

/** Whether this card is the person remembered's. */
export async function isSubjectCard(db: Db, personId: string): Promise<boolean> {
  const place = (await db.select({ subject: settings.subjectPersonId }).from(settings).where(eq(settings.id, 1)).limit(1))[0];
  return !!place?.subject && place.subject === personId;
}

/** After an admin changed the card of the person remembered: the place takes the same names. */
export async function nameFromSubjectCard(db: Db, name: string, names: Names): Promise<void> {
  await db.update(settings).set({ name, names: clean(names), updatedAt: new Date() }).where(eq(settings.id, 1));
}
