"use server";

import { eq, sql } from "drizzle-orm";
import { refresh } from "next/cache";
import { requireAdmin } from "@/lib/auth";
import { getDb } from "@/lib/db/client";
import { people, settings as settingsTable } from "@/lib/db/schema";
import { newId } from "@/lib/ids";
import { getSettings } from "@/lib/memories";

/**
 * The card of the person remembered (settings.subjectPersonId), made by an admin: a person like
 * the others, so the memories with them gather on it and they can be found by face, but shown
 * apart, first, and known to the selection's AI (lib/calm.ts). Someone who already added them by
 * hand (the same name, in any language) becomes the card; nothing is made twice.
 */
export async function makeSubjectCard(): Promise<{ ok: boolean; id?: string }> {
  const viewer = await requireAdmin();
  const db = await getDb();
  const place = await getSettings(db);
  if (!place) return { ok: false };
  if (place.subjectPersonId) return { ok: true, id: place.subjectPersonId };
  const names = [place.name, ...Object.values(place.names ?? {})].map((name) => name?.trim()).filter((name): name is string => !!name);
  let id: string | null = null;
  for (const name of names) {
    const [same] = await db
      .select({ id: people.id })
      .from(people)
      .where(sql`lower(${people.name}) = lower(${name}) or exists (select 1 from jsonb_each_text(${people.names}) as n where lower(n.value) = lower(${name}))`)
      .limit(1);
    if (same) {
      id = same.id;
      break;
    }
  }
  if (!id) {
    id = newId();
    await db.insert(people).values({ id, name: place.name, names: place.names ?? {}, createdBy: viewer.id });
  }
  await db.update(settingsTable).set({ subjectPersonId: id, updatedAt: new Date() }).where(eq(settingsTable.id, 1));
  refresh();
  return { ok: true, id };
}
