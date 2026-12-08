import "server-only";
import { asc, inArray, isNull } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { comments, hearts, inbox, members, memories, noteComments, noteHearts, notes, people, places, slideshows } from "@/lib/db/schema";
import { localMemberName } from "@/lib/local-names";

/**
 * The members (of these) who have added nothing here: no memory, comment, note, reply under a note, heart, person,
 * place, slideshow or photo waiting to be reviewed. Only they can be removed altogether (Manage);
 * anyone who added something can only be blocked, so nothing anyone added is ever lost by it.
 */
export async function membersWithNothing(db: Db, ids: string[]): Promise<Set<string>> {
  if (ids.length === 0) return new Set();
  const lists = await Promise.all([
    db.selectDistinct({ id: memories.authorId }).from(memories).where(inArray(memories.authorId, ids)),
    db.selectDistinct({ id: comments.memberId }).from(comments).where(inArray(comments.memberId, ids)),
    db.selectDistinct({ id: notes.memberId }).from(notes).where(inArray(notes.memberId, ids)),
    db.selectDistinct({ id: hearts.memberId }).from(hearts).where(inArray(hearts.memberId, ids)),
    db.selectDistinct({ id: noteComments.memberId }).from(noteComments).where(inArray(noteComments.memberId, ids)),
    db.selectDistinct({ id: noteHearts.memberId }).from(noteHearts).where(inArray(noteHearts.memberId, ids)),
    db.selectDistinct({ id: inbox.ownerId }).from(inbox).where(inArray(inbox.ownerId, ids)),
    db.selectDistinct({ id: slideshows.createdBy }).from(slideshows).where(inArray(slideshows.createdBy, ids)),
    db.selectDistinct({ id: people.createdBy }).from(people).where(inArray(people.createdBy, ids)),
    db.selectDistinct({ id: places.createdBy }).from(places).where(inArray(places.createdBy, ids)),
  ]);
  const added = new Set(lists.flat().flatMap((row) => (row.id ? [row.id] : [])));
  return new Set(ids.filter((id) => !added.has(id)));
}

/** Everyone who can come in (not blocked), by name: to choose who sees a slideshow. */
export async function listMembers(db: Db): Promise<{ id: string; name: string }[]> {
  return db.select({ id: members.id, name: localMemberName() }).from(members).where(isNull(members.revokedAt)).orderBy(asc(members.name));
}
