import { and, asc, count, eq, gt, gte, inArray, isNotNull, ne, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { accessRequests, commentHearts, comments, hearts, inbox, members, memories, noteCommentHearts, noteComments, noteHearts, notes, sessions, yearAnswers, yearAsks } from "@/lib/db/schema";
import { faceUrl } from "@/lib/face";
import { localMemberName } from "@/lib/local-names";
import { cardPortrait } from "@/lib/member-face";

/**
 * "Updates" for admins (app/activity): what happened on the site in the last weeks, from what it
 * already keeps (memories, comments, hearts, notes and their replies and hearts, answers about years, requests, sessions), in two
 * lists: what others did ("new"), and what this admin did ("mine": what they added or approved, in
 * batches, with a way to see each batch; what waits in "To review"; whom they invited; whom they
 * asked about years). Nothing new is recorded for it but when the admin last opened it.
 * (Not lib/updates.ts: that one is about new versions of the app.)
 */

/** How far back the page looks. */
export const ACTIVITY_DAYS = 30;
/** Rows closer together than this belong to one batch (an approval, an upload, someone's photos). */
const BATCH_GAP = 15 * 60_000;
/** At most this many entries in each list. */
const MOST = 150;

export type ActivityKind =
  | "added"
  | "comment"
  | "heart"
  | "commentHeart"
  | "note"
  | "noteComment"
  | "noteHeart"
  | "noteCommentHeart"
  | "answers"
  | "request"
  | "firstVisit"
  | "approved"
  | "uploaded"
  | "invited"
  | "asked";

export type ActivityEntry = {
  key: string;
  kind: ActivityKind;
  at: Date;
  who: { name: string; face: string | null } | null;
  /** How many things (photos in a batch, hearts, answers). */
  count: number;
  /** The memory's title, the note's first words, or the names asked. */
  title: string | null;
  thumbs: string[];
  href: string;
  /** For a batch of memories: the years they are from, and where they went. */
  years?: { from: number; to: number } | null;
  where?: "personal" | "everyone" | "selection" | null;
  /** For answers: how many years were changed. For an invitation: whether they came in yet. */
  changed?: number;
  joined?: boolean;
};

/** Splits rows into runs (oldest first) with no gap longer than `gap` between neighbours. */
export function inBatches<T extends { at: Date }>(rows: T[], gap = BATCH_GAP): T[][] {
  const sorted = [...rows].sort((a, b) => a.at.getTime() - b.at.getTime());
  const out: T[][] = [];
  for (const row of sorted) {
    const last = out[out.length - 1];
    if (last && row.at.getTime() - last[last.length - 1].at.getTime() <= gap) last.push(row);
    else out.push([row]);
  }
  return out;
}

/** Groups rows by a key, keeping each group's rows in their order. */
function byKey<T>(rows: T[], key: (row: T) => string): Map<string, T[]> {
  const out = new Map<string, T[]>();
  for (const row of rows) out.set(key(row), [...(out.get(key(row)) ?? []), row]);
  return out;
}

/** A file kept here, as its address (as lib/page.ts mediaUrl; that file is for the server only). */
const mediaUrl = (path: string | null | undefined): string | null => (path ? `/media/${path}` : null);
const thumbsOf = (rows: { thumbPath: string | null }[], most = 3) => rows.flatMap((row) => mediaUrl(row.thumbPath) ?? []).slice(0, most);
export function yearsOf(rows: { year: number | null }[]): { from: number; to: number } | null {
  const years = rows.flatMap((row) => (row.year ? [row.year] : []));
  return years.length ? { from: Math.min(...years), to: Math.max(...years) } : null;
}
const newestFirst = (a: ActivityEntry, b: ActivityEntry) => b.at.getTime() - a.at.getTime();
/** A note's first words, to name it in a line: cut at a word's end. */
export function noteWords(text: string, most = 40): string {
  const words = text.replace(/\s+/g, " ").trim();
  if (words.length <= most) return words;
  const cut = words.slice(0, most + 1);
  const space = cut.lastIndexOf(" ");
  return `${(space > most / 2 ? cut.slice(0, space) : cut.slice(0, most)).trimEnd()}…`;
}
const iso = (date: Date) => date.toISOString();

/** The link to see one batch of memories someone added (app/activity/added). */
export function batchHref(by: string, from: Date, to: Date): string {
  return `/activity/added?by=${encodeURIComponent(by)}&from=${encodeURIComponent(iso(from))}&to=${encodeURIComponent(iso(new Date(to.getTime() + 1000)))}`;
}

export async function activityFor(
  db: Db,
  viewer: { id: string; name: string },
  selectionOn: boolean,
  now = new Date(),
): Promise<{ news: ActivityEntry[]; mine: ActivityEntry[] }> {
  const since = new Date(now.getTime() - ACTIVITY_DAYS * 86_400_000);
  const person = { name: localMemberName(), photo: members.photo, picture: members.picture, portrait: cardPortrait };
  const face = (row: { name: string; photo: string | null; picture: string | null; portrait: string | null }) => ({ name: row.name, face: faceUrl(row) });
  const memory = { memoryId: memories.id, title: memories.title, thumbPath: memories.thumbPath };

  const [added, said, loved, lovedWords, wall, replied, lovedNotes, lovedReplies, answered, asked, mineAdded, waiting, invited, firsts, requests] = await Promise.all([
    db
      .select({ id: memories.id, at: memories.createdAt, by: memories.authorId, thumbPath: memories.thumbPath, year: memories.year, ...person })
      .from(memories)
      .innerJoin(members, eq(members.id, memories.authorId))
      .where(and(gte(memories.createdAt, since), ne(memories.authorId, viewer.id)))
      .orderBy(asc(memories.createdAt)),
    db
      .select({ id: comments.id, at: comments.createdAt, ...memory, ...person })
      .from(comments)
      .innerJoin(members, eq(members.id, comments.memberId))
      .innerJoin(memories, eq(memories.id, comments.memoryId))
      .where(and(gte(comments.createdAt, since), ne(comments.memberId, viewer.id))),
    db
      .select({ at: hearts.createdAt, by: hearts.memberId, ...memory, ...person })
      .from(hearts)
      .innerJoin(members, eq(members.id, hearts.memberId))
      .innerJoin(memories, eq(memories.id, hearts.memoryId))
      .where(and(gte(hearts.createdAt, since), ne(hearts.memberId, viewer.id))),
    db
      .select({ at: commentHearts.createdAt, commentId: commentHearts.commentId, ...memory, ...person })
      .from(commentHearts)
      .innerJoin(members, eq(members.id, commentHearts.memberId))
      .innerJoin(comments, eq(comments.id, commentHearts.commentId))
      .innerJoin(memories, eq(memories.id, comments.memoryId))
      .where(and(gte(commentHearts.createdAt, since), ne(commentHearts.memberId, viewer.id))),
    db
      .select({ id: notes.id, at: notes.createdAt, text: notes.text, ...person })
      .from(notes)
      .innerJoin(members, eq(members.id, notes.memberId))
      .where(and(gte(notes.createdAt, since), ne(notes.memberId, viewer.id))),
    db
      .select({ id: noteComments.id, at: noteComments.createdAt, noteId: notes.id, noteText: notes.text, ...person })
      .from(noteComments)
      .innerJoin(members, eq(members.id, noteComments.memberId))
      .innerJoin(notes, eq(notes.id, noteComments.noteId))
      .where(and(gte(noteComments.createdAt, since), ne(noteComments.memberId, viewer.id))),
    db
      .select({ at: noteHearts.createdAt, by: noteHearts.memberId, noteId: notes.id, noteText: notes.text, ...person })
      .from(noteHearts)
      .innerJoin(members, eq(members.id, noteHearts.memberId))
      .innerJoin(notes, eq(notes.id, noteHearts.noteId))
      .where(and(gte(noteHearts.createdAt, since), ne(noteHearts.memberId, viewer.id))),
    db
      .select({ at: noteCommentHearts.createdAt, commentId: noteCommentHearts.commentId, noteId: notes.id, noteText: notes.text, ...person })
      .from(noteCommentHearts)
      .innerJoin(members, eq(members.id, noteCommentHearts.memberId))
      .innerJoin(noteComments, eq(noteComments.id, noteCommentHearts.commentId))
      .innerJoin(notes, eq(notes.id, noteComments.noteId))
      .where(and(gte(noteCommentHearts.createdAt, since), ne(noteCommentHearts.memberId, viewer.id))),
    db
      .select({ id: yearAsks.id, at: yearAsks.sentAt, ...person })
      .from(yearAsks)
      .innerJoin(members, eq(members.id, yearAsks.memberId))
      .where(and(isNotNull(yearAsks.sentAt), gte(yearAsks.sentAt, since))),
    db
      .select({ id: yearAsks.id, at: yearAsks.createdAt, ...person })
      .from(yearAsks)
      .innerJoin(members, eq(members.id, yearAsks.memberId))
      .where(and(eq(yearAsks.askedBy, viewer.id), gte(yearAsks.createdAt, since))),
    db
      .select({ id: memories.id, at: memories.createdAt, thumbPath: memories.thumbPath, year: memories.year, calm: memories.calm })
      .from(memories)
      .where(and(gte(memories.createdAt, since), eq(memories.authorId, viewer.id)))
      .orderBy(asc(memories.createdAt)),
    db
      .select({ id: inbox.id, at: inbox.createdAt, thumbPath: inbox.thumbPath })
      .from(inbox)
      .where(and(eq(inbox.ownerId, viewer.id), gte(inbox.createdAt, since)))
      .orderBy(asc(inbox.createdAt)),
    db
      .select({ id: members.id, at: members.createdAt, lastSeenAt: members.lastSeenAt, ...person })
      .from(members)
      .where(and(eq(members.invitedBy, viewer.name), gte(members.createdAt, since))),
    // When each member first came in, as far as the site still knows: their oldest session.
    db
      .select({ id: sessions.memberId, at: sql<string>`min(${sessions.createdAt})` })
      .from(sessions)
      .where(ne(sessions.memberId, viewer.id))
      .groupBy(sessions.memberId)
      .having(gte(sql`min(${sessions.createdAt})`, since)),
    db.select({ id: accessRequests.id, at: accessRequests.createdAt, name: accessRequests.name }).from(accessRequests).where(gte(accessRequests.createdAt, since)),
  ]);
  const ids = (rows: { id: string }[]) => rows.map((row) => row.id);
  const [answerRows, askedRows, firstPeople] = await Promise.all([
    answered.length
      ? db
          .select({ askId: yearAnswers.askId, n: count(), changed: sql<number>`count(*) filter (where ${yearAnswers.answer} = 'changed')`.mapWith(Number) })
          .from(yearAnswers)
          .where(inArray(yearAnswers.askId, ids(answered)))
          .groupBy(yearAnswers.askId)
      : Promise.resolve([]),
    asked.length ? db.select({ askId: yearAnswers.askId, n: count() }).from(yearAnswers).where(inArray(yearAnswers.askId, ids(asked))).groupBy(yearAnswers.askId) : Promise.resolve([]),
    firsts.length ? db.select({ id: members.id, ...person }).from(members).where(inArray(members.id, ids(firsts))) : Promise.resolve([]),
  ]);
  const answersOf = new Map(answerRows.map((row) => [row.askId, row]));
  const askedOf = new Map(askedRows.map((row) => [row.askId, Number(row.n)]));
  const peopleOf = new Map(firstPeople.map((row) => [row.id, row]));

  const news: ActivityEntry[] = [];
  for (const [by, rows] of byKey(added, (row) => row.by ?? "")) {
    for (const batch of inBatches(rows)) {
      const first = batch[0];
      const last = batch[batch.length - 1];
      news.push({ key: `added-${by}-${iso(first.at)}`, kind: "added", at: last.at, who: face(first), count: batch.length, title: null, thumbs: thumbsOf(batch), href: batchHref(by, first.at, last.at), years: yearsOf(batch) });
    }
  }
  for (const row of said) {
    news.push({ key: `comment-${row.id}`, kind: "comment", at: row.at, who: face(row), count: 1, title: row.title, thumbs: thumbsOf([row], 1), href: `/m/${row.memoryId}` });
  }
  // Hearts from one person on one day: one line.
  for (const [, rows] of byKey(loved, (row) => `${row.by}-${iso(row.at).slice(0, 10)}`)) {
    const last = rows.reduce((a, b) => (a.at > b.at ? a : b));
    news.push({ key: `heart-${last.by}-${iso(last.at)}`, kind: "heart", at: last.at, who: face(last), count: rows.length, title: rows.length === 1 ? last.title : null, thumbs: thumbsOf(rows), href: `/m/${last.memoryId}` });
  }
  for (const row of lovedWords) {
    news.push({ key: `cheart-${row.commentId}-${iso(row.at)}`, kind: "commentHeart", at: row.at, who: face(row), count: 1, title: row.title, thumbs: thumbsOf([row], 1), href: `/m/${row.memoryId}` });
  }
  for (const row of wall) {
    news.push({ key: `note-${row.id}`, kind: "note", at: row.at, who: face(row), count: 1, title: row.text.replace(/\s+/g, " ").trim().slice(0, 90), thumbs: [], href: `/wall#note-${row.id}` });
  }
  for (const row of replied) {
    news.push({ key: `ncomment-${row.id}`, kind: "noteComment", at: row.at, who: face(row), count: 1, title: noteWords(row.noteText), thumbs: [], href: `/wall#note-${row.noteId}` });
  }
  // Hearts on notes from one person on one day: one line, as on memories.
  for (const [, rows] of byKey(lovedNotes, (row) => `${row.by}-${iso(row.at).slice(0, 10)}`)) {
    const last = rows.reduce((a, b) => (a.at > b.at ? a : b));
    news.push({
      key: `nheart-${last.by}-${iso(last.at)}`,
      kind: "noteHeart",
      at: last.at,
      who: face(last),
      count: rows.length,
      title: rows.length === 1 ? noteWords(last.noteText) : null,
      thumbs: [],
      href: rows.length === 1 ? `/wall#note-${last.noteId}` : "/wall",
    });
  }
  for (const row of lovedReplies) {
    news.push({ key: `ncheart-${row.commentId}-${iso(row.at)}`, kind: "noteCommentHeart", at: row.at, who: face(row), count: 1, title: noteWords(row.noteText), thumbs: [], href: `/wall#note-${row.noteId}` });
  }
  for (const row of answered) {
    const counts = answersOf.get(row.id);
    news.push({ key: `answers-${row.id}`, kind: "answers", at: row.at!, who: face(row), count: Number(counts?.n ?? 0), title: null, thumbs: [], href: "/years/answers", changed: counts?.changed ?? 0 });
  }
  for (const row of requests) {
    news.push({ key: `request-${row.id}`, kind: "request", at: row.at, who: { name: row.name, face: null }, count: 1, title: null, thumbs: [], href: "/family?tab=requests" });
  }
  for (const row of firsts) {
    const who = peopleOf.get(row.id);
    if (!who) continue;
    news.push({ key: `first-${row.id}`, kind: "firstVisit", at: new Date(row.at), who: face(who), count: 1, title: null, thumbs: [], href: "/family" });
  }

  const mine: ActivityEntry[] = [];
  for (const batch of inBatches(mineAdded)) {
    const first = batch[0];
    const last = batch[batch.length - 1];
    const where = !selectionOn ? "everyone" : batch.every((row) => row.calm === "in") ? "selection" : "personal";
    mine.push({ key: `approved-${iso(first.at)}`, kind: "approved", at: last.at, who: null, count: batch.length, title: null, thumbs: thumbsOf(batch), href: batchHref(viewer.id, first.at, last.at), years: yearsOf(batch), where });
  }
  for (const batch of inBatches(waiting)) {
    const last = batch[batch.length - 1];
    mine.push({ key: `uploaded-${iso(batch[0].at)}`, kind: "uploaded", at: last.at, who: null, count: batch.length, title: null, thumbs: thumbsOf(batch), href: "/inbox?show=photos" });
  }
  for (const row of invited) {
    mine.push({ key: `invited-${row.id}`, kind: "invited", at: row.at, who: face(row), count: 1, title: null, thumbs: [], href: "/family", joined: row.lastSeenAt !== null });
  }
  for (const batch of inBatches(asked, 5 * 60_000)) {
    const last = batch[batch.length - 1];
    mine.push({
      key: `asked-${iso(batch[0].at)}`,
      kind: "asked",
      at: last.at,
      who: null,
      count: Math.max(0, ...batch.map((row) => askedOf.get(row.id) ?? 0)),
      title: batch.map((row) => row.name).join(", "),
      thumbs: [],
      href: "/years/answers",
    });
  }
  return { news: news.sort(newestFirst).slice(0, MOST), mine: mine.sort(newestFirst).slice(0, MOST) };
}

/**
 * How many things others did since this admin last opened "Updates" (or in the last week, before
 * the first time): the number on the bell. Rows, not lines: a quick count on every page.
 */
export async function unseenActivity(db: Db, viewer: { id: string }, seenAt: Date | null, now = new Date()): Promise<number> {
  const after = seenAt ?? new Date(now.getTime() - 7 * 86_400_000);
  const n = async (query: PromiseLike<{ n: number }[]>) => Number((await query)[0]?.n ?? 0);
  const totals = await Promise.all([
    n(db.select({ n: count() }).from(memories).where(and(gt(memories.createdAt, after), ne(memories.authorId, viewer.id)))),
    n(db.select({ n: count() }).from(comments).where(and(gt(comments.createdAt, after), ne(comments.memberId, viewer.id)))),
    n(db.select({ n: count() }).from(hearts).where(and(gt(hearts.createdAt, after), ne(hearts.memberId, viewer.id)))),
    n(db.select({ n: count() }).from(commentHearts).where(and(gt(commentHearts.createdAt, after), ne(commentHearts.memberId, viewer.id)))),
    n(db.select({ n: count() }).from(notes).where(and(gt(notes.createdAt, after), ne(notes.memberId, viewer.id)))),
    n(db.select({ n: count() }).from(noteComments).where(and(gt(noteComments.createdAt, after), ne(noteComments.memberId, viewer.id)))),
    n(db.select({ n: count() }).from(noteHearts).where(and(gt(noteHearts.createdAt, after), ne(noteHearts.memberId, viewer.id)))),
    n(db.select({ n: count() }).from(noteCommentHearts).where(and(gt(noteCommentHearts.createdAt, after), ne(noteCommentHearts.memberId, viewer.id)))),
    n(db.select({ n: count() }).from(yearAsks).where(gt(yearAsks.sentAt, after))),
    n(db.select({ n: count() }).from(accessRequests).where(gt(accessRequests.createdAt, after))),
  ]);
  return totals.reduce((a, b) => a + b, 0);
}
