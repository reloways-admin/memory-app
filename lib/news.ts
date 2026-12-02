import "server-only";
import { and, count, desc, eq, gte, isNotNull, isNull, ne, or, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { comments, eventTitles, members, memories, settings as settingsTable } from "@/lib/db/schema";
import type { Lang } from "@/lib/dates";
import { isLang } from "@/lib/i18n/messages";
import { newToken } from "@/lib/ids";
import { getSettings, SHOWN } from "@/lib/memories";
import { nameFor } from "@/lib/names";
import { sendHtml } from "@/lib/mail";
import { dueForNews, newsEmail, newsTotal, type News } from "@/lib/news-mail";

/**
 * The weekly email with what's new: once a week (app/api/news/route.ts, by Vercel's schedule), to
 * every member with an email who hasn't turned it off, in their language, only when something
 * new came in. Nothing goes out until an admin turns it on (Manage → The place). An admin can
 * send it to themselves first, to see it.
 */

const WEEK = 7 * 86_400_000;

/** The place's address for links in emails: as set, as Vercel names production, or as this request came. */
async function siteUrl(): Promise<string> {
  const fixed = process.env.APP_URL?.trim();
  if (fixed) return fixed.replace(/\/$/, "");
  const production = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (production) return `https://${production.replace(/^https?:\/\//, "").replace(/\/$/, "")}`;
  const { appUrl } = await import("@/lib/google");
  return appUrl();
}

/** What came in since then: memories by kind, who added them, days that got a name, comments. */
export async function whatsNew(db: Db, since: Date, lang: Lang): Promise<News> {
  const [kinds, authors, named, said] = await Promise.all([
    db.select({ kind: memories.kind, n: count() }).from(memories).where(and(SHOWN, gte(memories.createdAt, since))).groupBy(memories.kind),
    db
      .select({ name: members.name, n: count() })
      .from(memories)
      .innerJoin(members, eq(members.id, memories.authorId))
      .where(and(SHOWN, gte(memories.createdAt, since)))
      .groupBy(members.name)
      .orderBy(desc(count())),
    db
      .select({ title: eventTitles.title, names: eventTitles.names })
      .from(eventTitles)
      .where(and(gte(eventTitles.updatedAt, since), ne(eventTitles.title, ""), or(isNull(eventTitles.kind), ne(eventTitles.kind, "not_trip"))))
      .orderBy(desc(eventTitles.updatedAt))
      .limit(5),
    db.select({ n: count() }).from(comments).where(gte(comments.createdAt, since)),
  ]);
  const of = (...wanted: string[]) => kinds.filter((row) => wanted.includes(row.kind)).reduce((sum, row) => sum + Number(row.n), 0);
  return {
    photos: of("photo", "video"),
    voices: of("audio"),
    stories: of("story"),
    moments: of("chat"),
    comments: Number(said[0]?.n ?? 0),
    authors: authors.map((row) => ({ name: row.name, n: Number(row.n) })),
    named: named.map((row) => row.names?.[lang] || row.title),
  };
}

export type NewsResult = { ok: boolean; sent: number; reason?: "off" | "not_due" | "nothing" | "no_email" | "failed" };

/**
 * The week's email. Scheduled: only when an admin turned it on and a week has passed; it is then
 * marked as sent (also when nothing was new, so next week counts from now). `testTo`: to that one
 * admin only, whatever the switch, and nothing is marked.
 */
export async function sendNews(db: Db, options: { now?: Date; testTo?: { email: string | null; lang: Lang } } = {}): Promise<NewsResult> {
  const now = options.now ?? new Date();
  const s = await getSettings(db);
  if (!s) return { ok: false, sent: 0, reason: "failed" };
  const test = options.testTo;
  if (!test && !s.newsOn) return { ok: true, sent: 0, reason: "off" };
  if (!test && !dueForNews(s.newsSentAt, now)) return { ok: true, sent: 0, reason: "not_due" };
  const since = s.newsSentAt && now.getTime() - s.newsSentAt.getTime() < 2 * WEEK ? s.newsSentAt : new Date(now.getTime() - WEEK);
  const site = await siteUrl();
  const fallback: Lang = isLang(s.defaultLang) ? s.defaultLang : "en";
  const newsByLang = new Map<Lang, News>();
  const newsIn = async (lang: Lang) => newsByLang.get(lang) ?? newsByLang.set(lang, await whatsNew(db, since, lang)).get(lang)!;

  if (test) {
    if (!test.email) return { ok: false, sent: 0, reason: "no_email" };
    const news = await newsIn(test.lang);
    if (newsTotal(news) === 0) return { ok: true, sent: 0, reason: "nothing" };
    const mail = newsEmail(test.lang, nameFor(s, test.lang), news, site, `${site}/me?tab=signin`);
    return (await sendHtml(test.email, mail.subject, mail.html)) ? { ok: true, sent: 1 } : { ok: false, sent: 0, reason: "failed" };
  }

  if (newsTotal(await newsIn(fallback)) === 0) {
    await db.update(settingsTable).set({ newsSentAt: now }).where(eq(settingsTable.id, 1));
    return { ok: true, sent: 0, reason: "nothing" };
  }
  const readers = await db
    .select({ id: members.id, email: members.email, lang: members.lang, token: members.newsToken })
    .from(members)
    .where(and(isNotNull(members.email), isNull(members.revokedAt), eq(members.newsEmail, true)));
  let sent = 0;
  for (const reader of readers) {
    if (!reader.email) continue;
    let token = reader.token;
    if (!token) {
      token = newToken();
      await db.update(members).set({ newsToken: token }).where(eq(members.id, reader.id));
    }
    const lang: Lang = reader.lang && isLang(reader.lang) ? reader.lang : fallback;
    const mail = newsEmail(lang, nameFor(s, lang), await newsIn(lang), site, `${site}/news/off/${token}`);
    if (await sendHtml(reader.email, mail.subject, mail.html).catch(() => false)) sent++;
  }
  await db.update(settingsTable).set({ newsSentAt: now }).where(eq(settingsTable.id, 1));
  return { ok: true, sent };
}

/** For Manage: this week so far (in the admin's language), and when it last went out. */
export async function newsPreview(db: Db, lang: Lang): Promise<{ total: number; since: Date }> {
  const s = await getSettings(db);
  const now = Date.now();
  const since = s?.newsSentAt && now - s.newsSentAt.getTime() < 2 * WEEK ? s.newsSentAt : new Date(now - WEEK);
  return { total: newsTotal(await whatsNew(db, since, lang)), since };
}

/** How many members would get it now (with an email, not turned off). */
export async function newsReaders(db: Db): Promise<number> {
  const rows = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(members)
    .where(and(isNotNull(members.email), isNull(members.revokedAt), eq(members.newsEmail, true)));
  return Number(rows[0]?.n ?? 0);
}
