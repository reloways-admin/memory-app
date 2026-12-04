import "server-only";
import { and, count, desc, eq, gt, gte, inArray, isNotNull, isNull, lt, ne, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { comments, eventTitles, hearts, mailPhotos, members, memories, notes, settings as settingsTable } from "@/lib/db/schema";
import type { Lang } from "@/lib/dates";
import { isLang } from "@/lib/i18n/messages";
import { hashToken, newToken } from "@/lib/ids";
import { getSettings, SHOWN } from "@/lib/memories";
import { mailLang } from "@/lib/seen-lang";
import { nameFor } from "@/lib/names";
import { sendHtml } from "@/lib/mail";
import { dueForNews, newsCount, newsEmail, newsTotal, type News, type NewsPreview } from "@/lib/news-mail";

/**
 * The weekly email with what's new: once a week (app/api/news/route.ts, by Vercel's schedule), to
 * every member with an email who hasn't turned it off, in their language, only when something
 * new came in. Nothing goes out until an admin turns it on (Manage → The place). An admin can
 * send it to themselves first, to see it.
 *
 * Only the shared album, as each reader can see it: never what someone shared as personal (a
 * memory, a comment, a note), never what is hidden, and for someone who sees only the quiet
 * selection (lib/calm.ts), only what it shows (and no wall or named days: those pages don't open
 * for them).
 */

const WEEK = 7 * 86_400_000;

/** The place's address for links in emails: as set, as Vercel names production, or as this request came. */
export async function siteUrl(): Promise<string> {
  const fixed = process.env.APP_URL?.trim();
  if (fixed) return fixed.replace(/\/$/, "");
  const production = process.env.VERCEL_PROJECT_PRODUCTION_URL?.trim();
  if (production) return `https://${production.replace(/^https?:\/\//, "").replace(/\/$/, "")}`;
  const { appUrl } = await import("@/lib/google");
  return appUrl();
}

/**
 * The memories of the shared album: shown, and not shared as personal. `selection`: only what the
 * quiet selection shows (lib/calm.ts: inSelection), for someone who sees nothing else.
 */
export function sharedWhere(selection = false): SQL {
  if (selection) return and(SHOWN, or(eq(memories.calm, "in"), and(eq(memories.kind, "story"), isNull(memories.calm))))!;
  return and(SHOWN, or(isNull(memories.calm), ne(memories.calm, "personal")))!;
}

/** The small photos of one email run: an address for each (lib/db/schema.ts mailPhotos), made once per photo. */
export type PhotoAddress = (memoryId: string) => Promise<string>;

const MAIL_PHOTO_DAYS = 30;

/** Makes the small photos' addresses for one run, each valid for 30 days; forgets the expired ones. */
export async function mailPhotoAddresses(db: Db, now: Date): Promise<PhotoAddress> {
  await db.delete(mailPhotos).where(lt(mailPhotos.expiresAt, now));
  const made = new Map<string, string>();
  return async (memoryId) => {
    const known = made.get(memoryId);
    if (known) return known;
    const token = newToken();
    await db.insert(mailPhotos).values({ tokenHash: hashToken(token), memoryId, expiresAt: new Date(now.getTime() + MAIL_PHOTO_DAYS * 86_400_000) });
    const path = `/p/w/${token}.jpg`;
    made.set(memoryId, path);
    return path;
  };
}

/**
 * The stored small photo behind an email's photo address (app/p/w/[token]), or null: only before it
 * expires, and only while the photo (or video) is shown and in the selection.
 */
export async function mailPhotoFile(db: Db, token: string, now = new Date()): Promise<string | null> {
  const row = (
    await db
      .select({ thumbPath: memories.thumbPath, kind: memories.kind, hiddenAt: memories.hiddenAt, calm: memories.calm })
      .from(mailPhotos)
      .innerJoin(memories, eq(memories.id, mailPhotos.memoryId))
      .where(and(eq(mailPhotos.tokenHash, hashToken(token)), gt(mailPhotos.expiresAt, now)))
      .limit(1)
  )[0];
  if (!row || row.hiddenAt || row.calm !== "in" || !row.thumbPath || (row.kind !== "photo" && row.kind !== "video")) return null;
  return row.thumbPath;
}

/**
 * What came in since then, of the shared album as this reader sees it (`selection`: they see only
 * the quiet selection): memories by kind, notes on the wall, comments and hearts on those memories,
 * who added the memories and notes, and the days that got a name. With `preview`, also a look at
 * them (lib/news-mail.ts NewsPreview): who added photos and videos, with small photos of those in
 * the selection (`photo` makes their addresses), stories with their first words, recordings,
 * chat moments, notes, comments, and the memory with the most hearts.
 */
export async function whatsNew(db: Db, since: Date, lang: Lang, selection = false, options: { preview?: boolean; photo?: PhotoAddress } = {}): Promise<News> {
  const shared = sharedWhere(selection);
  const wallOpen = !selection;
  const none = Promise.resolve([] as { name: string; n: number }[]);
  const [kinds, memoryAuthors, named, said, hearted, wall, noteAuthors] = await Promise.all([
    db.select({ kind: memories.kind, n: count() }).from(memories).where(and(shared, gte(memories.createdAt, since))).groupBy(memories.kind),
    db
      .select({ name: members.name, n: count() })
      .from(memories)
      .innerJoin(members, eq(members.id, memories.authorId))
      .where(and(shared, gte(memories.createdAt, since)))
      .groupBy(members.name),
    wallOpen
      ? db
          .select({ title: eventTitles.title, names: eventTitles.names })
          .from(eventTitles)
          .where(and(gte(eventTitles.updatedAt, since), ne(eventTitles.title, ""), or(isNull(eventTitles.kind), ne(eventTitles.kind, "not_trip"))))
          .orderBy(desc(eventTitles.updatedAt))
          .limit(5)
      : Promise.resolve([]),
    db
      .select({ n: count() })
      .from(comments)
      .innerJoin(memories, eq(memories.id, comments.memoryId))
      .where(and(gte(comments.createdAt, since), eq(comments.personal, false), shared)),
    db
      .select({ n: count() })
      .from(hearts)
      .innerJoin(memories, eq(memories.id, hearts.memoryId))
      .where(and(gte(hearts.createdAt, since), shared)),
    wallOpen ? db.select({ n: count() }).from(notes).where(and(gte(notes.createdAt, since), eq(notes.personal, false))) : Promise.resolve([]),
    wallOpen
      ? db
          .select({ name: members.name, n: count() })
          .from(notes)
          .innerJoin(members, eq(members.id, notes.memberId))
          .where(and(gte(notes.createdAt, since), eq(notes.personal, false)))
          .groupBy(members.name)
      : none,
  ]);
  const of = (...wanted: string[]) => kinds.filter((row) => wanted.includes(row.kind)).reduce((sum, row) => sum + Number(row.n), 0);
  const authors = new Map<string, number>();
  for (const row of [...memoryAuthors, ...noteAuthors]) authors.set(row.name, (authors.get(row.name) ?? 0) + Number(row.n));
  return {
    photos: of("photo"),
    videos: of("video"),
    voices: of("audio"),
    stories: of("story"),
    moments: of("chat"),
    comments: Number(said[0]?.n ?? 0),
    hearts: Number(hearted[0]?.n ?? 0),
    wall: Number(wall[0]?.n ?? 0),
    authors: [...authors].map(([name, n]) => ({ name, n })).sort((a, b) => b.n - a.n),
    named: named.map((row) => row.names?.[lang] || row.title),
    ...(options.preview ? { preview: await previewOf(db, since, shared, wallOpen, options.photo) } : {}),
  };
}

/** A few of each, the newest first (lib/news-mail.ts shows them). */
const FEW = 3;
/** Small photos for each who added photos or videos: three fit side by side on a phone. */
const SHOTS = 3;

/** The look at what came in, for the weekly email (whatsNew with `preview`). */
async function previewOf(db: Db, since: Date, shared: SQL, wallOpen: boolean, photo?: PhotoAddress): Promise<NewsPreview> {
  const recent = and(shared, gte(memories.createdAt, since));
  const albumKinds = inArray(memories.kind, ["photo", "video"]);
  const [byAuthor, stories, voices, moments, wall, said, loved] = await Promise.all([
    db
      .select({ authorId: memories.authorId, name: members.name, kind: memories.kind, n: count() })
      .from(memories)
      .innerJoin(members, eq(members.id, memories.authorId))
      .where(and(recent, albumKinds))
      .groupBy(memories.authorId, members.name, memories.kind),
    db
      .select({ id: memories.id, title: memories.title, text: memories.text, author: members.name })
      .from(memories)
      .leftJoin(members, eq(members.id, memories.authorId))
      .where(and(recent, eq(memories.kind, "story")))
      .orderBy(desc(memories.createdAt))
      .limit(FEW),
    db
      .select({ id: memories.id, title: memories.title, seconds: memories.duration, author: members.name })
      .from(memories)
      .leftJoin(members, eq(members.id, memories.authorId))
      .where(and(recent, eq(memories.kind, "audio")))
      .orderBy(desc(memories.createdAt))
      .limit(FEW),
    db
      .select({ id: memories.id, title: memories.title, name: memories.chatName, author: members.name })
      .from(memories)
      .leftJoin(members, eq(members.id, memories.authorId))
      .where(and(recent, eq(memories.kind, "chat")))
      .orderBy(desc(memories.createdAt))
      .limit(FEW),
    wallOpen
      ? db
          .select({ text: notes.text, author: members.name })
          .from(notes)
          .leftJoin(members, eq(members.id, notes.memberId))
          .where(and(gte(notes.createdAt, since), eq(notes.personal, false)))
          .orderBy(desc(notes.createdAt))
          .limit(FEW)
      : Promise.resolve([]),
    db
      .select({ id: memories.id, title: memories.title, kind: memories.kind, text: comments.text, author: members.name })
      .from(comments)
      .innerJoin(memories, eq(memories.id, comments.memoryId))
      .leftJoin(members, eq(members.id, comments.memberId))
      .where(and(gte(comments.createdAt, since), eq(comments.personal, false), shared))
      .orderBy(desc(comments.createdAt))
      .limit(FEW),
    db
      .select({ id: memories.id, title: memories.title, kind: memories.kind, n: count() })
      .from(hearts)
      .innerJoin(memories, eq(memories.id, hearts.memoryId))
      .where(and(gte(hearts.createdAt, since), shared))
      .groupBy(memories.id, memories.title, memories.kind)
      .orderBy(desc(count()), memories.id)
      .limit(1),
  ]);
  const people = new Map<string, { authorId: string; author: string; photos: number; videos: number }>();
  for (const row of byAuthor) {
    if (!row.authorId) continue;
    const one = people.get(row.authorId) ?? { authorId: row.authorId, author: row.name, photos: 0, videos: 0 };
    if (row.kind === "video") one.videos += Number(row.n);
    else one.photos += Number(row.n);
    people.set(row.authorId, one);
  }
  const top = [...people.values()].sort((a, b) => b.photos + b.videos - (a.photos + a.videos)).slice(0, FEW);
  const albums = await Promise.all(
    top.map(async (one) => {
      const mine = and(recent, albumKinds, eq(memories.authorId, one.authorId));
      const [first, chosen] = await Promise.all([
        db.select({ id: memories.id }).from(memories).where(mine).orderBy(desc(memories.createdAt), memories.id).limit(1),
        // Small photos only of what an admin put in the selection.
        photo
          ? db
              .select({ id: memories.id, kind: memories.kind, width: memories.width, height: memories.height })
              .from(memories)
              .where(and(mine, eq(memories.calm, "in"), isNotNull(memories.thumbPath)))
              .orderBy(desc(memories.createdAt), memories.id)
              .limit(SHOTS)
          : Promise.resolve([]),
      ]);
      const shots = [];
      for (const shot of chosen) {
        const tall = shot.width && shot.height ? shot.height / shot.width : null;
        shots.push({ id: shot.id, src: await photo!(shot.id), video: shot.kind === "video", tall });
      }
      return { author: one.author, photos: one.photos, videos: one.videos, first: first[0]?.id ?? "", shots };
    }),
  );
  return {
    albums: albums.filter((album) => album.first),
    stories: stories.map((row) => ({ id: row.id, title: row.title, text: row.text, author: row.author })),
    voices: voices.map((row) => ({ id: row.id, title: row.title, seconds: row.seconds, author: row.author })),
    moments: moments.map((row) => ({ id: row.id, title: row.title || row.name, author: row.author })),
    notes: wall.map((row) => ({ text: row.text, author: row.author })),
    comments: said.map((row) => ({ id: row.id, title: row.title, kind: row.kind, text: row.text, author: row.author })),
    loved: loved[0] ? { id: loved[0].id, title: loved[0].title, kind: loved[0].kind } : null,
  };
}

/** Whether the quiet selection is on with something in it: then a reader who isn't an admin or let see everything sees only it. */
async function selectionReady(db: Db, calmOn: boolean): Promise<boolean> {
  if (!calmOn) return false;
  return (await db.select({ id: memories.id }).from(memories).where(eq(memories.calm, "in")).limit(1)).length > 0;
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
  const newsBy = new Map<string, News>();
  let photo: PhotoAddress | null = null;
  const newsIn = async (lang: Lang, selection = false) => {
    const key = `${lang}:${selection}`;
    const known = newsBy.get(key);
    if (known) return known;
    photo ??= await mailPhotoAddresses(db, now);
    const news = await whatsNew(db, since, lang, selection, { preview: true, photo });
    newsBy.set(key, news);
    return news;
  };

  if (test) {
    if (!test.email) return { ok: false, sent: 0, reason: "no_email" };
    const news = await newsIn(test.lang);
    if (newsCount(news) === 0) return { ok: true, sent: 0, reason: "nothing" };
    const mail = newsEmail(test.lang, nameFor(s, test.lang), news, site, `${site}/me?tab=emails`);
    return (await sendHtml(test.email, mail.subject, mail.html)) ? { ok: true, sent: 1 } : { ok: false, sent: 0, reason: "failed" };
  }

  if (newsCount(await newsIn(fallback)) === 0) {
    await db.update(settingsTable).set({ newsSentAt: now }).where(eq(settingsTable.id, 1));
    return { ok: true, sent: 0, reason: "nothing" };
  }
  const readers = await db
    .select({ id: members.id, email: members.email, lang: members.lang, seenLang: members.seenLang, token: members.newsToken, role: members.role, fullView: members.fullView })
    .from(members)
    .where(and(isNotNull(members.email), isNull(members.revokedAt), eq(members.newsEmail, true)));
  const ready = await selectionReady(db, s.calmOn);
  let sent = 0;
  for (const reader of readers) {
    if (!reader.email) continue;
    const lang = mailLang(reader, fallback);
    const selection = ready && !["owner", "admin"].includes(reader.role) && !reader.fullView;
    const news = await newsIn(lang, selection);
    if (newsCount(news) === 0) continue;
    let token = reader.token;
    if (!token) {
      token = newToken();
      await db.update(members).set({ newsToken: token }).where(eq(members.id, reader.id));
    }
    const mail = newsEmail(lang, nameFor(s, lang), news, site, `${site}/news/off/${token}`);
    if (await sendHtml(reader.email, mail.subject, mail.html).catch(() => false)) sent++;
  }
  await db.update(settingsTable).set({ newsSentAt: now }).where(eq(settingsTable.id, 1));
  return { ok: true, sent };
}

/** For Manage: this week so far in the shared album (new memories, and notes, comments or hearts besides), and since when. */
export async function newsPreview(db: Db, lang: Lang): Promise<{ total: number; more: number; since: Date }> {
  const s = await getSettings(db);
  const now = Date.now();
  const since = s?.newsSentAt && now - s.newsSentAt.getTime() < 2 * WEEK ? s.newsSentAt : new Date(now - WEEK);
  const news = await whatsNew(db, since, lang);
  return { total: newsTotal(news), more: newsCount(news) - newsTotal(news), since };
}

/** How many members would get it now (with an email, not turned off). */
export async function newsReaders(db: Db): Promise<number> {
  const rows = await db
    .select({ n: sql<number>`count(*)::int` })
    .from(members)
    .where(and(isNotNull(members.email), isNull(members.revokedAt), eq(members.newsEmail, true)));
  return Number(rows[0]?.n ?? 0);
}
