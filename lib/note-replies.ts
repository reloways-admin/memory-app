import { asc, eq, inArray } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { members, noteCommentHearts, noteComments, noteHearts } from "@/lib/db/schema";
import { faceUrl } from "@/lib/face";
import { cardPortrait } from "@/lib/member-face";
import { localMemberName } from "@/lib/local-names";

/**
 * Hearts and replies under the notes on the wall (components/NoteReplies.tsx), as on Facebook: a
 * heart on the note, replies under it, answers under a reply (one step in: an answer to an answer
 * goes under the same reply), a heart on each. Whoever may see a note may read its replies and
 * leave a heart, a reply or an answer (seesNote); a reply has no "personal" of its own: it is seen
 * where its note is.
 */

export type HeartPerson = { id: string; name: string };
/** A reply, its times as ISO strings (it goes to the browser as it is). */
export type NoteReply = {
  id: string;
  text: string;
  createdAt: string;
  editedAt: string | null;
  memberId: string | null;
  memberName: string | null;
  memberFace: string | null;
  hearts: HeartPerson[];
  /** The reply this answers; null for a reply to the note itself. */
  parentId: string | null;
  /** Under a reply to the note: its answers, oldest first (an answer has none of its own). */
  answers: NoteReply[];
};
export type NoteThread = { hearts: HeartPerson[]; replies: NoteReply[] };

export const EMPTY_THREAD: NoteThread = { hearts: [], replies: [] };

/**
 * Whether this viewer sees a note (lib/wall.ts listNotes): one for everyone, anyone; a personal one,
 * its writer and whoever sees more than the selection (admins included: their reach is never closed).
 */
export function seesNote(reach: { id: string; closed: boolean }, note: { personal: boolean; memberId: string | null }): boolean {
  return !reach.closed || !note.personal || note.memberId === reach.id;
}

/** For each of these notes: who left a heart (names, in the order they came), and its replies, oldest first. */
export async function noteThreads(db: Db, noteIds: string[]): Promise<Map<string, NoteThread>> {
  const out = new Map<string, NoteThread>();
  if (noteIds.length === 0) return out;
  const [loved, rows] = await Promise.all([
    db
      .select({ noteId: noteHearts.noteId, id: members.id, name: localMemberName() })
      .from(noteHearts)
      .innerJoin(members, eq(members.id, noteHearts.memberId))
      .where(inArray(noteHearts.noteId, noteIds))
      .orderBy(asc(noteHearts.createdAt)),
    db
      .select({
        id: noteComments.id,
        noteId: noteComments.noteId,
        text: noteComments.text,
        createdAt: noteComments.createdAt,
        editedAt: noteComments.editedAt,
        memberId: noteComments.memberId,
        parentId: noteComments.parentId,
        memberName: localMemberName(),
        memberPhoto: members.photo,
        memberPicture: members.picture,
        memberPortrait: cardPortrait,
      })
      .from(noteComments)
      .leftJoin(members, eq(members.id, noteComments.memberId))
      .where(inArray(noteComments.noteId, noteIds))
      .orderBy(asc(noteComments.createdAt), asc(noteComments.id)),
  ]);
  const replyHearts = rows.length
    ? await db
        .select({ commentId: noteCommentHearts.commentId, id: members.id, name: localMemberName() })
        .from(noteCommentHearts)
        .innerJoin(members, eq(members.id, noteCommentHearts.memberId))
        .where(
          inArray(
            noteCommentHearts.commentId,
            rows.map((row) => row.id),
          ),
        )
        .orderBy(asc(noteCommentHearts.createdAt))
    : [];
  const heartsOf = new Map<string, HeartPerson[]>();
  for (const row of replyHearts) heartsOf.set(row.commentId, [...(heartsOf.get(row.commentId) ?? []), { id: row.id, name: row.name }]);
  const thread = (noteId: string) => {
    const kept = out.get(noteId) ?? { hearts: [], replies: [] };
    out.set(noteId, kept);
    return kept;
  };
  for (const row of loved) thread(row.noteId).hearts.push({ id: row.id, name: row.name });
  const made = new Map<string, NoteReply>();
  for (const { memberPhoto, memberPicture, memberPortrait, noteId, ...row } of rows) {
    const reply: NoteReply = {
      ...row,
      createdAt: row.createdAt.toISOString(),
      editedAt: row.editedAt ? row.editedAt.toISOString() : null,
      memberFace: faceUrl({ photo: memberPhoto, picture: memberPicture, portrait: memberPortrait }),
      hearts: heartsOf.get(row.id) ?? [],
      answers: [],
    };
    made.set(reply.id, reply);
    // Oldest first, so a reply is always made before its answers.
    const parent = reply.parentId ? made.get(reply.parentId) : undefined;
    if (parent) parent.answers.push(reply);
    else thread(noteId).replies.push(reply);
  }
  return out;
}

/** Every reply and answer of these threads (to translate them all at once). */
export function allReplies(threads: Map<string, NoteThread>): NoteReply[] {
  return [...threads.values()].flatMap((thread) => thread.replies.flatMap((reply) => [reply, ...reply.answers]));
}

/**
 * Who is emailed about a new reply (lib/reply-mail.ts): the note's writer ("note"), and the writer of
 * the reply or answer it answers ("answer"). One email each: someone who is both gets "answer", the
 * nearer one. Never the one who wrote it.
 */
export function replyRecipients(input: { by: string; noteWriter: string | null; answered: string | null }): { memberId: string; why: "note" | "answer" }[] {
  const out: { memberId: string; why: "note" | "answer" }[] = [];
  if (input.answered && input.answered !== input.by) out.push({ memberId: input.answered, why: "answer" });
  if (input.noteWriter && input.noteWriter !== input.by && input.noteWriter !== input.answered) out.push({ memberId: input.noteWriter, why: "note" });
  return out;
}
