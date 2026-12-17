import { and, desc, eq, gt, gte, inArray, isNotNull, isNull, lte, ne } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { comments, members, memories, noteComments, notes } from "@/lib/db/schema";
import type { Lang } from "@/lib/dates";
import { isLang } from "@/lib/i18n/messages";
import { newToken } from "@/lib/ids";
import { getSettings } from "@/lib/memories";
import { nameFor } from "@/lib/names";
import { noteWords } from "@/lib/activity";
import { replyRecipients } from "@/lib/note-replies";
import { repliesEmail, targetWords, type ReplyItem, type ReplyOn } from "@/lib/reply-mail";
import { mailLang } from "@/lib/seen-lang";

type Send = (to: string, subject: string, html: string) => Promise<boolean>;

/**
 * The email about comments (the family asked, 2026-12-17): whoever added something (a memory, a note on the wall)
 * hears when someone comments on it, and whoever is answered hears about the answer. At most one email
 * an hour to each: the first goes at once; what comes within the hour waits, and goes with the next
 * one, sent by the next comment after the hour or by the run every quarter of an hour
 * (app/api/news/replies). Each in their own language, only to members who have an email, still come
 * in, and kept the switch on (My settings → Emails, or the link in the email); a personal comment only
 * to whoever may see it.
 */
export const REPLY_GAP = 60 * 60_000;
/** A first email looks back this far: what came before was never waiting for one. */
const FIRST_LOOK = 15 * 60_000;
/** An email never looks back further than this, whatever happened in between. */
const FARTHEST = 2 * 24 * 60 * 60_000;
/** The most comments one email lists; the rest are on the site. */
const MOST = 20;

type Arrived = ReplyItem & { at: Date; by: string };

type Reader = { id: string; seesPersonal: boolean };

/** What came to a member after `since`: comments on what they added, replies to their notes, answers to their replies. */
export async function arrivedFor(db: Db, reader: Reader, since: Date, site: string): Promise<Arrived[]> {
  const [onMemories, onNotes, answers] = await Promise.all([
    db
      .select({ id: comments.id, by: comments.memberId, text: comments.text, at: comments.createdAt, personal: comments.personal, memoryId: memories.id, kind: memories.kind, title: memories.title, words: memories.text })
      .from(comments)
      .innerJoin(memories, eq(memories.id, comments.memoryId))
      .where(and(eq(memories.authorId, reader.id), isNotNull(comments.memberId), ne(comments.memberId, reader.id), gt(comments.createdAt, since)))
      .orderBy(desc(comments.createdAt))
      .limit(MOST),
    db
      .select({ id: noteComments.id, by: noteComments.memberId, text: noteComments.text, at: noteComments.createdAt, noteId: notes.id, noteText: notes.text })
      .from(noteComments)
      .innerJoin(notes, eq(notes.id, noteComments.noteId))
      .where(and(eq(notes.memberId, reader.id), isNotNull(noteComments.memberId), ne(noteComments.memberId, reader.id), gt(noteComments.createdAt, since)))
      .orderBy(desc(noteComments.createdAt))
      .limit(MOST),
    db
      .select({ id: noteComments.id, by: noteComments.memberId, text: noteComments.text, at: noteComments.createdAt, noteId: notes.id, noteText: notes.text })
      .from(noteComments)
      .innerJoin(notes, eq(notes.id, noteComments.noteId))
      .where(and(eq(noteComments.toMemberId, reader.id), isNotNull(noteComments.memberId), ne(noteComments.memberId, reader.id), gt(noteComments.createdAt, since)))
      .orderBy(desc(noteComments.createdAt))
      .limit(MOST),
  ]);
  const out: Arrived[] = [];
  for (const row of onMemories) {
    if (row.personal && !reader.seesPersonal) continue;
    out.push({ why: "memory", on: row.kind as ReplyOn, who: "", by: row.by!, words: row.text, target: targetWords(row.title, row.words), url: `${site}/m/${row.memoryId}`, at: row.at });
  }
  // An answer to their reply under their own note says so: it is the closer of the two.
  const answered = new Set(answers.map((row) => row.id));
  for (const row of answers) {
    out.push({ why: "answer", on: "note", who: "", by: row.by!, words: row.text, target: noteWords(row.noteText), url: `${site}/notes/${row.noteId}`, at: row.at });
  }
  for (const row of onNotes) {
    if (answered.has(row.id)) continue;
    out.push({ why: "note", on: "note", who: "", by: row.by!, words: row.text, target: noteWords(row.noteText), url: `${site}/notes/${row.noteId}`, at: row.at });
  }
  return out.sort((a, b) => a.at.getTime() - b.at.getTime()).slice(-MOST);
}

/**
 * One member's email with what came since their last one, unless one went less than an hour ago
 * (then it waits). Returns whether an email went.
 */
export async function mailArrived(db: Db, memberId: string, input: { site: string; send: Send; now?: Date }): Promise<boolean> {
  const now = input.now ?? new Date();
  const [settings, rows] = await Promise.all([
    getSettings(db),
    db
      .select({
        id: members.id,
        email: members.email,
        lang: members.lang,
        seenLang: members.seenLang,
        token: members.newsToken,
        on: members.replyEmail,
        revokedAt: members.revokedAt,
        last: members.replyMailAt,
        role: members.role,
        fullView: members.fullView,
      })
      .from(members)
      .where(eq(members.id, memberId))
      .limit(1),
  ]);
  const person = rows[0];
  if (!person?.email || !person.on || person.revokedAt) return false;
  if (person.last && now.getTime() - person.last.getTime() < REPLY_GAP) return false;
  const since = new Date(Math.max(person.last ? person.last.getTime() : now.getTime() - FIRST_LOOK, now.getTime() - FARTHEST));
  // A personal comment is seen by admins and whoever sees everything, or by all while the selection is off (lib/calm.ts).
  const reader = { id: person.id, seesPersonal: person.role !== "member" || person.fullView || !settings?.calmOn };
  const items = await arrivedFor(db, reader, since, input.site);
  if (items.length === 0) return false;
  // Taken only if no one else sent in the meantime (two comments at once): one email, not two.
  const taken = await db
    .update(members)
    .set({ replyMailAt: now })
    .where(and(eq(members.id, person.id), person.last ? eq(members.replyMailAt, person.last) : isNull(members.replyMailAt)))
    .returning({ id: members.id });
  if (taken.length === 0) return false;
  let token = person.token;
  if (!token) {
    token = newToken();
    await db.update(members).set({ newsToken: token }).where(eq(members.id, person.id));
  }
  const fallback: Lang = isLang(settings?.defaultLang) ? settings.defaultLang : "en";
  const lang = mailLang(person, fallback);
  const writers = await db
    .select({ id: members.id, name: members.name, names: members.names })
    .from(members)
    .where(inArray(members.id, [...new Set(items.map((item) => item.by))]));
  const nameOf = new Map(writers.map((one) => [one.id, one.names?.[lang] || one.name]));
  const mail = repliesEmail(lang, {
    place: settings ? nameFor(settings, lang) : "",
    items: items.map((item) => ({ why: item.why, on: item.on, who: nameOf.get(item.by) ?? "", words: item.words, target: item.target, url: item.url })),
    offUrl: `${input.site}/news/off/${token}?what=replies`,
  });
  const sent = await input.send(person.email, mail.subject, mail.html).catch(() => false);
  // Not sent: what it held goes with the next one, as if this one never was.
  if (!sent) await db.update(members).set({ replyMailAt: person.last }).where(eq(members.id, person.id));
  return sent;
}

/**
 * After a new comment on a memory, or a reply or answer under a note (app/actions.ts): to whom it
 * belongs, now or with their next email. `kind`: "memory" (comments) or "note" (note_comments).
 */
export async function sendReplyEmails(db: Db, input: { kind: "memory" | "note"; id: string; site: string; send: Send; now?: Date }): Promise<{ sent: number }> {
  let to: string[] = [];
  if (input.kind === "memory") {
    const row = (
      await db
        .select({ by: comments.memberId, author: memories.authorId })
        .from(comments)
        .innerJoin(memories, eq(memories.id, comments.memoryId))
        .where(eq(comments.id, input.id))
        .limit(1)
    )[0];
    if (row?.by && row.author && row.author !== row.by) to = [row.author];
  } else {
    const row = (
      await db
        .select({ by: noteComments.memberId, answered: noteComments.toMemberId, noteWriter: notes.memberId })
        .from(noteComments)
        .innerJoin(notes, eq(notes.id, noteComments.noteId))
        .where(eq(noteComments.id, input.id))
        .limit(1)
    )[0];
    if (row?.by) to = replyRecipients({ by: row.by, noteWriter: row.noteWriter, answered: row.answered }).map((one) => one.memberId);
  }
  let sent = 0;
  // One after another: a few emails at most, each through the mail service in turn.
  for (const memberId of to) if (await mailArrived(db, memberId, input)) sent++;
  return { sent };
}

/**
 * The run every quarter of an hour (app/api/news/replies): whoever got an email more than an hour
 * ago, and in the last two days, gets what came since, if anything did.
 */
export async function sendWaitingReplies(db: Db, input: { site: string; send: Send; now?: Date }): Promise<{ sent: number }> {
  const now = input.now ?? new Date();
  const waiting = await db
    .select({ id: members.id })
    .from(members)
    .where(
      and(
        eq(members.replyEmail, true),
        isNotNull(members.email),
        isNull(members.revokedAt),
        lte(members.replyMailAt, new Date(now.getTime() - REPLY_GAP)),
        gte(members.replyMailAt, new Date(now.getTime() - FARTHEST)),
      ),
    );
  let sent = 0;
  for (const { id } of waiting) if (await mailArrived(db, id, { ...input, now })) sent++;
  return { sent };
}
