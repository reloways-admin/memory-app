import { and, eq, gt, inArray, isNotNull, isNull, ne } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { commentHearts, comments, hearts, members, memories, noteCommentHearts, noteComments, noteHearts, notes } from "@/lib/db/schema";
import type { Lang } from "@/lib/dates";
import { isLang } from "@/lib/i18n/messages";
import { newToken } from "@/lib/ids";
import { getSettings } from "@/lib/memories";
import { nameFor } from "@/lib/names";
import { noteWords } from "@/lib/activity";
import { heartsEmail, targetWords, type HeartItem, type ReplyOn } from "@/lib/reply-mail";
import { mailLang } from "@/lib/seen-lang";

type Send = (to: string, subject: string, html: string) => Promise<boolean>;

/**
 * Once a day (app/api/news; the family asked, 2026-12-17): to whoever added or wrote something, one email with the
 * hearts others left on it since their last one: on their memories, their notes on the wall, their
 * comments and their replies under notes. Who, on what, a link to each; nothing when there were none.
 * Never an email for each heart. Only to members who have an email, still come in, and kept the
 * switch on (My settings → Emails, or the link in the email).
 */
/** A first email looks back a day: the hearts before were never waiting for one. */
const FIRST_LOOK = 24 * 60 * 60_000;
/** Never further back than this, whatever happened in between. */
const FARTHEST = 2 * 24 * 60 * 60_000;
/** The most things one email lists; the rest are on the site. */
const MOST = 20;

type Heart = { owner: string; by: string; at: Date; key: string; on: HeartItem["on"]; target: string; url: string };

/** Every heart left after `since` by someone other than whoever owns what it is on. */
async function heartsSince(db: Db, since: Date, site: string): Promise<Heart[]> {
  const [onMemories, onComments, onNotes, onReplies] = await Promise.all([
    db
      .select({ owner: memories.authorId, by: hearts.memberId, at: hearts.createdAt, id: memories.id, kind: memories.kind, title: memories.title, text: memories.text })
      .from(hearts)
      .innerJoin(memories, eq(memories.id, hearts.memoryId))
      .where(and(gt(hearts.createdAt, since), isNotNull(memories.authorId), ne(hearts.memberId, memories.authorId))),
    db
      .select({ owner: comments.memberId, by: commentHearts.memberId, at: commentHearts.createdAt, id: comments.id, memoryId: comments.memoryId, text: comments.text })
      .from(commentHearts)
      .innerJoin(comments, eq(comments.id, commentHearts.commentId))
      .where(and(gt(commentHearts.createdAt, since), isNotNull(comments.memberId), ne(commentHearts.memberId, comments.memberId))),
    db
      .select({ owner: notes.memberId, by: noteHearts.memberId, at: noteHearts.createdAt, id: notes.id, text: notes.text })
      .from(noteHearts)
      .innerJoin(notes, eq(notes.id, noteHearts.noteId))
      .where(and(gt(noteHearts.createdAt, since), isNotNull(notes.memberId), ne(noteHearts.memberId, notes.memberId))),
    db
      .select({ owner: noteComments.memberId, by: noteCommentHearts.memberId, at: noteCommentHearts.createdAt, id: noteComments.id, noteId: noteComments.noteId, text: noteComments.text })
      .from(noteCommentHearts)
      .innerJoin(noteComments, eq(noteComments.id, noteCommentHearts.commentId))
      .where(and(gt(noteCommentHearts.createdAt, since), isNotNull(noteComments.memberId), ne(noteCommentHearts.memberId, noteComments.memberId))),
  ]);
  return [
    ...onMemories.map((row) => ({ owner: row.owner!, by: row.by, at: row.at, key: `m:${row.id}`, on: row.kind as ReplyOn, target: targetWords(row.title, row.text), url: `${site}/m/${row.id}` })),
    ...onComments.map((row) => ({ owner: row.owner!, by: row.by, at: row.at, key: `c:${row.id}`, on: "comment" as const, target: targetWords(null, row.text), url: `${site}/m/${row.memoryId}` })),
    ...onNotes.map((row) => ({ owner: row.owner!, by: row.by, at: row.at, key: `n:${row.id}`, on: "note" as const, target: noteWords(row.text), url: `${site}/notes/${row.id}` })),
    ...onReplies.map((row) => ({ owner: row.owner!, by: row.by, at: row.at, key: `r:${row.id}`, on: "comment" as const, target: targetWords(null, row.text), url: `${site}/notes/${row.noteId}` })),
  ];
}

/** The day's emails: one to each member who got hearts since their last one. */
export async function sendHeartSummaries(db: Db, input: { site: string; send: Send; now?: Date }): Promise<{ sent: number }> {
  const now = input.now ?? new Date();
  const all = await heartsSince(db, new Date(now.getTime() - FARTHEST), input.site);
  const owners = [...new Set(all.map((one) => one.owner))];
  if (owners.length === 0) return { sent: 0 };
  const [settings, people] = await Promise.all([
    getSettings(db),
    db
      .select({
        id: members.id,
        email: members.email,
        lang: members.lang,
        seenLang: members.seenLang,
        token: members.newsToken,
        last: members.heartMailAt,
      })
      .from(members)
      .where(and(inArray(members.id, owners), eq(members.heartEmail, true), isNotNull(members.email), isNull(members.revokedAt))),
  ]);
  const givers = await db
    .select({ id: members.id, name: members.name, names: members.names })
    .from(members)
    .where(inArray(members.id, [...new Set(all.map((one) => one.by))]));
  const giver = new Map(givers.map((one) => [one.id, one]));
  const fallback: Lang = isLang(settings?.defaultLang) ? settings.defaultLang : "en";
  let sent = 0;
  // One after another: one email each, through the mail service in turn.
  for (const person of people) {
    const since = Math.max(person.last ? person.last.getTime() : now.getTime() - FIRST_LOOK, now.getTime() - FARTHEST);
    const mine = all.filter((one) => one.owner === person.id && one.at.getTime() > since).sort((a, b) => a.at.getTime() - b.at.getTime());
    if (mine.length === 0) continue;
    const lang = mailLang(person, fallback);
    // One line for each thing, the names in the order the hearts came; the thing with the latest heart first.
    const byThing = new Map<string, { item: HeartItem; at: number }>();
    for (const one of mine) {
      const who = giver.get(one.by);
      const name = who?.names?.[lang] || who?.name || "";
      const now = byThing.get(one.key);
      if (now) {
        if (!now.item.names.includes(name)) now.item.names.push(name);
        now.at = one.at.getTime();
      } else byThing.set(one.key, { item: { on: one.on, names: [name], target: one.target, url: one.url }, at: one.at.getTime() });
    }
    const items = [...byThing.values()].sort((a, b) => b.at - a.at).slice(0, MOST).map((one) => one.item);
    let token = person.token;
    if (!token) {
      token = newToken();
      await db.update(members).set({ newsToken: token }).where(eq(members.id, person.id));
    }
    const mail = heartsEmail(lang, { place: settings ? nameFor(settings, lang) : "", items, offUrl: `${input.site}/news/off/${token}?what=hearts` });
    if (await input.send(person.email!, mail.subject, mail.html).catch(() => false)) {
      await db.update(members).set({ heartMailAt: now }).where(eq(members.id, person.id));
      sent++;
    }
  }
  return { sent };
}
