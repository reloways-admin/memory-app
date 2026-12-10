import "server-only";
import { after } from "next/server";
import { and, count, desc, eq, gte, inArray, isNotNull, isNull, max, min, ne, or } from "drizzle-orm";
import { getDb, type Db } from "@/lib/db/client";
import { accessRequests, members, memories, notes } from "@/lib/db/schema";
import type { Lang } from "@/lib/dates";
import { isPublicDemo } from "@/lib/demo";
import { isLang } from "@/lib/i18n/messages";
import { newToken } from "@/lib/ids";
import { mailConfig, sendHtml } from "@/lib/mail";
import { getSettings } from "@/lib/memories";
import { nameFor } from "@/lib/names";
import { mailLang } from "@/lib/seen-lang";
import { sharedWhere, siteUrl } from "@/lib/news";
import { alertDue, alertEmail, arrivalsTotal, type Arrivals } from "@/lib/alert-mail";

/**
 * The email to admins when something new comes in: memories (once they are published, so a
 * photo waiting in someone's own "To review" is not news yet), notes on the wall, and requests to
 * come in. Only the shared album: never what someone shared as personal. Each admin with an email gets it, until they turn it off (My settings, or the link in
 * the email), and never for what they added themselves.
 *
 * It goes out right away, then at most once an hour to each admin (lib/alert-mail.ts, ALERT_GAP):
 * what comes in meanwhile goes with the next email, which always says what came in since the last
 * one. The daily run (app/api/news/route.ts) sends what an hour held back, if nothing new came after.
 */

/** The first email looks back a day at most; one after a long pause, a week. */
const FIRST_LOOK = 86_400_000;
const LONGEST_LOOK = 7 * 86_400_000;

/**
 * Where the email's button leads, as a path on the place: one memory itself; what one member added
 * together ("Updates" → app/activity/added); only notes, the wall; anything else, "Updates" (admins
 * only, as this email). Before, it was the home page, where the new memory was hard to find.
 */
export function arrivalsPath(byAuthor: { author: string | null; n: number; first: Date; last: Date; one: string }[], wall: number): string {
  const memoriesIn = byAuthor.reduce((sum, row) => sum + row.n, 0);
  if (memoriesIn === 0) return wall > 0 ? "/wall" : "/activity";
  if (wall > 0 || byAuthor.length !== 1) return "/activity";
  const [only] = byAuthor;
  if (only.n === 1) return `/m/${encodeURIComponent(only.one)}`;
  // The batch page takes a week at most.
  if (!only.author || only.last.getTime() - only.first.getTime() >= LONGEST_LOOK) return "/activity";
  // The batch page shows what that member added from `from` up to `to` (a second after the last).
  const window = new URLSearchParams({ by: only.author, from: only.first.toISOString(), to: new Date(only.last.getTime() + 1000).toISOString() });
  return `/activity/added?${window}`;
}

/** What came in since then to the shared album, not added by that admin, and where to see it. */
export async function arrivalsFor(db: Db, since: Date, adminId: string): Promise<Arrivals & { path: string }> {
  const shared = sharedWhere();
  const notMine = or(isNull(memories.authorId), ne(memories.authorId, adminId));
  const notMyNote = and(or(isNull(notes.memberId), ne(notes.memberId, adminId)), eq(notes.personal, false));
  const [kinds, memoryAuthors, byAuthor, wall, noteAuthors, requests] = await Promise.all([
    db.select({ kind: memories.kind, n: count() }).from(memories).where(and(shared, gte(memories.createdAt, since), notMine)).groupBy(memories.kind),
    db
      .select({ name: members.name, n: count() })
      .from(memories)
      .innerJoin(members, eq(members.id, memories.authorId))
      .where(and(shared, gte(memories.createdAt, since), notMine))
      .groupBy(members.name),
    db
      .select({ author: memories.authorId, n: count(), first: min(memories.createdAt), last: max(memories.createdAt), one: min(memories.id) })
      .from(memories)
      .where(and(shared, gte(memories.createdAt, since), notMine))
      .groupBy(memories.authorId),
    db.select({ n: count() }).from(notes).where(and(gte(notes.createdAt, since), notMyNote)),
    db
      .select({ name: members.name, n: count() })
      .from(notes)
      .innerJoin(members, eq(members.id, notes.memberId))
      .where(and(gte(notes.createdAt, since), notMyNote))
      .groupBy(members.name),
    db
      .select({ name: accessRequests.name, relation: accessRequests.relation })
      .from(accessRequests)
      .where(and(eq(accessRequests.status, "pending"), gte(accessRequests.createdAt, since)))
      .orderBy(desc(accessRequests.createdAt))
      .limit(20),
  ]);
  const of = (...wanted: string[]) => kinds.filter((row) => wanted.includes(row.kind)).reduce((sum, row) => sum + Number(row.n), 0);
  const authors = new Map<string, number>();
  for (const row of [...memoryAuthors, ...noteAuthors]) authors.set(row.name, (authors.get(row.name) ?? 0) + Number(row.n));
  const wallCount = Number(wall[0]?.n ?? 0);
  const batches = byAuthor.map((row) => ({ author: row.author, n: Number(row.n), first: new Date(row.first ?? since), last: new Date(row.last ?? since), one: row.one ?? "" }));
  return {
    path: arrivalsPath(batches, wallCount),
    photos: of("photo"),
    videos: of("video"),
    voices: of("audio"),
    stories: of("story"),
    moments: of("chat"),
    wall: wallCount,
    authors: [...authors].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n),
    requests: requests.map((row) => ({ name: row.name, relation: row.relation })),
  };
}

type Send = (to: string, subject: string, html: string) => Promise<boolean>;

/**
 * Sends each admin who is due what came in since their last email. Two runs at once send it
 * once: an admin's "last sent" is moved first, only if no other run moved it (and put back if the
 * email couldn't go).
 */
export async function alertAdmins(db: Db, options: { now?: Date; site: string; send?: Send }): Promise<{ sent: number }> {
  const now = options.now ?? new Date();
  const send = options.send ?? sendHtml;
  const s = await getSettings(db);
  if (!s) return { sent: 0 };
  const admins = await db
    .select({ id: members.id, email: members.email, lang: members.lang, seenLang: members.seenLang, token: members.newsToken, last: members.alertSentAt })
    .from(members)
    .where(and(inArray(members.role, ["owner", "admin"]), isNotNull(members.email), isNull(members.revokedAt), eq(members.alertEmail, true)));
  const fallback: Lang = isLang(s.defaultLang) ? s.defaultLang : "en";
  let sent = 0;
  for (const admin of admins) {
    if (!admin.email || !alertDue(admin.last, now)) continue;
    const since = new Date(Math.max(admin.last?.getTime() ?? now.getTime() - FIRST_LOOK, now.getTime() - LONGEST_LOOK));
    const news = await arrivalsFor(db, since, admin.id);
    if (arrivalsTotal(news) === 0 && news.requests.length === 0) continue;
    const claimed = await db
      .update(members)
      .set({ alertSentAt: now })
      .where(and(eq(members.id, admin.id), admin.last ? eq(members.alertSentAt, admin.last) : isNull(members.alertSentAt)))
      .returning({ id: members.id });
    if (!claimed.length) continue;
    let token = admin.token;
    if (!token) {
      token = newToken();
      await db.update(members).set({ newsToken: token }).where(eq(members.id, admin.id));
    }
    const lang = mailLang(admin, fallback);
    const mail = alertEmail(lang, nameFor(s, lang), news, {
      url: `${options.site}${news.path}`,
      requestsUrl: `${options.site}/family?tab=requests`,
      offUrl: `${options.site}/news/off/${token}?what=alerts`,
    });
    if (await send(admin.email, mail.subject, mail.html).catch(() => false)) sent++;
    else await db.update(members).set({ alertSentAt: admin.last }).where(and(eq(members.id, admin.id), eq(members.alertSentAt, now)));
  }
  return { sent };
}

/**
 * After something new came in (an action has saved it): the email goes after the answer, so no
 * one waits for it. Not in the public demo, and not where no email can go.
 */
export function alertLater(): void {
  if (isPublicDemo() || (process.env.VERCEL && !mailConfig())) return;
  after(async () => {
    try {
      await alertAdmins(await getDb(), { site: await siteUrl() });
    } catch {
      // It goes with the next email, or the daily run.
    }
  });
}
