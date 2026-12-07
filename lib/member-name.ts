import { and, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { members, people } from "@/lib/db/schema";

/** A name as typed: spaces tidied, at most 80 characters; null when nothing is left. */
export function cleanName(typed: string): string | null {
  const clean = typed.replace(/\s+/g, " ").trim().slice(0, 80);
  return clean || null;
}

/**
 * Writes a member's name anew (app/actions.ts renameMember, after its checks). Their names in each
 * language are cleared, to be written again (lib/translate-run.ts namesLater). Their card on People
 * follows only when it carried the same name, so a card the family named otherwise stays.
 */
export async function renameMemberRow(db: Db, memberId: string, name: string): Promise<"renamed" | "same" | "missing"> {
  const row = (await db.select({ name: members.name, personId: members.personId }).from(members).where(eq(members.id, memberId)).limit(1))[0];
  if (!row) return "missing";
  if (row.name === name) return "same";
  await db.update(members).set({ name, names: {} }).where(eq(members.id, memberId));
  if (row.personId) await db.update(people).set({ name, names: {} }).where(and(eq(people.id, row.personId), eq(people.name, row.name)));
  return "renamed";
}
