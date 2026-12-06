import { and, count, desc, eq, or } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db } from "@/lib/db/client";
import { faceUrl } from "@/lib/face";
import { cardPortrait } from "@/lib/member-face";
import { accessRequests, members, notes } from "@/lib/db/schema";
import { localMemberName } from "@/lib/local-names";

export type NoteRow = {
  id: string;
  text: string;
  createdAt: Date;
  memberId: string | null;
  memberName: string | null;
  memberFace: string | null;
  personal: boolean;
  /** Put right after it was written (app/actions.ts editNote), and by whom when not its writer. */
  editedAt: Date | null;
  editedBy: string | null;
  editorName: string | null;
};

/** Whoever put a note right, beside its writer in the same query. */
const editor = alias(members, "editor");

/**
 * The wall, newest first. On the selection (`forSelection`), only the notes written for everyone,
 * and the viewer's own personal ones; the personal area shows them all (lib/calm.ts).
 */
export async function listNotes(db: Db, limit = 300, forSelection?: { viewerId: string }): Promise<NoteRow[]> {
  const rows = await db
    .select({
      id: notes.id,
      text: notes.text,
      createdAt: notes.createdAt,
      memberId: notes.memberId,
      personal: notes.personal,
      memberName: localMemberName(),
      memberPhoto: members.photo,
      memberPicture: members.picture,
      memberPortrait: cardPortrait,
      editedAt: notes.editedAt,
      editedBy: notes.editedBy,
      editorName: localMemberName(undefined, editor),
    })
    .from(notes)
    .leftJoin(members, eq(members.id, notes.memberId))
    .leftJoin(editor, eq(editor.id, notes.editedBy))
    .where(forSelection ? or(eq(notes.personal, false), and(eq(notes.personal, true), eq(notes.memberId, forSelection.viewerId))) : undefined)
    .orderBy(desc(notes.createdAt), desc(notes.id))
    .limit(limit);
  return rows.map(({ memberPhoto, memberPicture, memberPortrait, ...row }) => ({ ...row, memberFace: faceUrl({ photo: memberPhoto, picture: memberPicture, portrait: memberPortrait }) }));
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
      // A member's suggestion (app/suggest): who suggested them, the address and the invitation's language.
      suggestedBy: localMemberName(),
      email: accessRequests.email,
      lang: accessRequests.lang,
    })
    .from(accessRequests)
    .leftJoin(members, eq(members.id, accessRequests.suggestedBy))
    .where(eq(accessRequests.status, "pending"))
    .orderBy(desc(accessRequests.createdAt));
}

/** A soft colour for a note, the same each time (by its id). */
export function noteTone(id: string): number {
  let sum = 0;
  for (const char of id) sum = (sum * 31 + char.charCodeAt(0)) % 9973;
  return sum % 5;
}
