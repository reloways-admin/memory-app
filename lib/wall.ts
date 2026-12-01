import { count, desc, eq } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { faceUrl } from "@/lib/face";
import { accessRequests, members, notes } from "@/lib/db/schema";

export type NoteRow = { id: string; text: string; createdAt: Date; memberId: string | null; memberName: string | null; memberFace: string | null };

/** The wall, newest first. */
export async function listNotes(db: Db, limit = 300): Promise<NoteRow[]> {
  const rows = await db
    .select({
      id: notes.id,
      text: notes.text,
      createdAt: notes.createdAt,
      memberId: notes.memberId,
      memberName: members.name,
      memberPhoto: members.photo,
      memberPicture: members.picture,
    })
    .from(notes)
    .leftJoin(members, eq(members.id, notes.memberId))
    .orderBy(desc(notes.createdAt), desc(notes.id))
    .limit(limit);
  return rows.map(({ memberPhoto, memberPicture, ...row }) => ({ ...row, memberFace: faceUrl({ photo: memberPhoto, picture: memberPicture }) }));
}

export async function pendingRequestCount(db: Db): Promise<number> {
  const rows = await db.select({ n: count() }).from(accessRequests).where(eq(accessRequests.status, "pending"));
  return Number(rows[0]?.n ?? 0);
}

export async function pendingRequests(db: Db) {
  return db
    .select({
      id: accessRequests.id,
      name: accessRequests.name,
      relation: accessRequests.relation,
      message: accessRequests.message,
      createdAt: accessRequests.createdAt,
    })
    .from(accessRequests)
    .where(eq(accessRequests.status, "pending"))
    .orderBy(desc(accessRequests.createdAt));
}

/** A soft colour for a note, the same each time (by its id). */
export function noteTone(id: string): number {
  let sum = 0;
  for (const char of id) sum = (sum * 31 + char.charCodeAt(0)) % 9973;
  return sum % 5;
}
