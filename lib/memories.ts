import type { Calm } from "@/lib/calm";
import type { Spot } from "@/lib/geo-shape";
import type { ThreadItem } from "@/lib/thread";
import { and, asc, count, desc, eq, inArray, isNotNull, isNull, ne, sql, type SQL } from "drizzle-orm";
import { alias } from "drizzle-orm/pg-core";
import type { Db } from "@/lib/db/client";
import { faceUrl } from "@/lib/face";
import { cardPortrait } from "@/lib/member-face";
import { localMemberName, localName } from "@/lib/local-names";
import { commentHearts, comments, hearts, memories, memoryPeople, members, people, places, settings } from "@/lib/db/schema";

/** Everything a card or a memory page shows, read in a few queries. */
export type MemoryCard = {
  id: string;
  kind: "photo" | "video" | "story" | "audio" | "chat";
  title: string | null;
  text: string;
  precision: "day" | "month" | "year" | "none";
  approx: boolean;
  year: number | null;
  month: number | null;
  day: number | null;
  takenAt: Date | null;
  thumbPath: string | null;
  fullPath: string | null;
  /** The photo in high quality, for downloading only (m/<id>/best.jpg); null for older photos. */
  bestPath: string | null;
  /** A Live Photo's few moving seconds, when it came with them. */
  clipPath: string | null;
  /** A video kept here (its frame in fullPath and thumbPath), and its length in seconds. */
  videoPath: string | null;
  duration: number | null;
  /** A recording kept here, its waveform (lib/audio.ts), and whether it is the remembered person's own voice. */
  audioPath: string | null;
  peaks: number[] | null;
  ownVoice: boolean;
  /** A voice message from a chat: who sent it, the chat's name, and "whatsapp" or "telegram". */
  speaker: string | null;
  chatName: string | null;
  chatApp: string | null;
  /** What is said in a recording, written down; a chat moment's messages (lib/thread.ts). */
  transcript: string | null;
  thread: ThreadItem[] | null;
  width: number | null;
  height: number | null;
  videoUrl: string | null;
  tags: string[];
  aiNote: string | null;
  /** The exact place: venue, address and its page on Google Maps. */
  spot: Spot | null;
  lat: number | null;
  lng: number | null;
  placeId: string | null;
  placeName: string | null;
  /** The place's name as the family wrote it (placeName is in the reader's language). */
  placeOriginal: string | null;
  authorId: string | null;
  authorName: string | null;
  /** The author's photo address (lib/face.ts), or null. */
  authorFace: string | null;
  createdAt: Date;
  people: { id: string; name: string }[];
  hearts: number;
  comments: number;
  /** When it was hidden from the family, and by whom (null: shown). Only getMemory and the Hidden page read hidden ones. */
  hiddenAt: Date | null;
  hiddenBy: string | null;
  /** The quiet selection (lib/calm.ts): "suggested", "in", "out" or null, and the AI's words why. */
  calm: Calm | null;
  calmWhy: string | null;
  /** The AI's year for a memory without a date (0: none), and why (app/date-guess-actions.ts). */
  dateGuess: number | null;
  dateGuessWhy: string | null;
  /** Kept for these members only (hidden from everyone else), or null. */
  onlyFor: string[] | null;
};

/** Shown to the family: not hidden. Every page that shows memories keeps to these. */
export const SHOWN = isNull(memories.hiddenAt);

/** In time: year, then month and day (unknown first: "sometime in…"), then the camera's clock. */
export const TIME_ORDER = [
  sql`${memories.year} asc nulls first`,
  sql`${memories.month} asc nulls first`,
  sql`${memories.day} asc nulls first`,
  sql`${memories.takenAt} asc nulls last`,
  asc(memories.createdAt),
  asc(memories.id),
];

/** The memories `where` asks for, as cards: only the shown ones, unless `withHidden`. */
export async function loadCards(
  db: Db,
  where: SQL | undefined,
  order: SQL[] = TIME_ORDER,
  limit?: number,
  withHidden = false,
): Promise<MemoryCard[]> {
  const query = db
    .select({
      id: memories.id,
      kind: memories.kind,
      title: memories.title,
      text: memories.text,
      precision: memories.precision,
      approx: memories.approx,
      year: memories.year,
      month: memories.month,
      day: memories.day,
      takenAt: memories.takenAt,
      thumbPath: memories.thumbPath,
      fullPath: memories.fullPath,
      bestPath: memories.bestPath,
      clipPath: memories.clipPath,
      videoPath: memories.videoPath,
      duration: memories.duration,
      audioPath: memories.audioPath,
      peaks: memories.peaks,
      ownVoice: memories.ownVoice,
      speaker: memories.speaker,
      chatName: memories.chatName,
      chatApp: memories.chatApp,
      transcript: memories.transcript,
      thread: memories.thread,
      width: memories.width,
      height: memories.height,
      videoUrl: memories.videoUrl,
      tags: memories.tags,
      aiNote: memories.aiNote,
      spot: memories.spot,
      lat: memories.lat,
      lng: memories.lng,
      placeId: memories.placeId,
      placeName: localName(places),
      placeOriginal: places.name,
      authorId: memories.authorId,
      authorName: localMemberName(),
      authorPhoto: members.photo,
      authorPicture: members.picture,
      authorPortrait: cardPortrait,
      createdAt: memories.createdAt,
      hiddenAt: memories.hiddenAt,
      hiddenBy: memories.hiddenBy,
      calm: memories.calm,
      calmWhy: memories.calmWhy,
      dateGuess: memories.dateGuess,
      dateGuessWhy: memories.dateGuessWhy,
      onlyFor: memories.onlyFor,
    })
    .from(memories)
    .leftJoin(places, eq(places.id, memories.placeId))
    .leftJoin(members, eq(members.id, memories.authorId))
    .where(withHidden ? where : and(SHOWN, where))
    .orderBy(...order);
  const rows = limit ? await query.limit(limit) : await query;
  if (rows.length === 0) return [];
  const ids = rows.map((row) => row.id);

  const [tagged, heartCounts, commentCounts] = await Promise.all([
    db
      .select({ memoryId: memoryPeople.memoryId, id: people.id, name: localName(people) })
      .from(memoryPeople)
      .innerJoin(people, eq(people.id, memoryPeople.personId))
      .where(inArray(memoryPeople.memoryId, ids))
      .orderBy(asc(people.name)),
    db
      .select({ memoryId: hearts.memoryId, n: count() })
      .from(hearts)
      .where(inArray(hearts.memoryId, ids))
      .groupBy(hearts.memoryId),
    db
      .select({ memoryId: comments.memoryId, n: count() })
      .from(comments)
      .where(inArray(comments.memoryId, ids))
      .groupBy(comments.memoryId),
  ]);
  const peopleOf = new Map<string, { id: string; name: string }[]>();
  for (const row of tagged) {
    const list = peopleOf.get(row.memoryId) ?? [];
    list.push({ id: row.id, name: row.name });
    peopleOf.set(row.memoryId, list);
  }
  const heartsOf = new Map(heartCounts.map((row) => [row.memoryId, Number(row.n)]));
  const commentsOf = new Map(commentCounts.map((row) => [row.memoryId, Number(row.n)]));
  return rows.map(({ authorPhoto, authorPicture, authorPortrait, ...row }) => ({
    ...row,
    authorFace: faceUrl({ photo: authorPhoto, picture: authorPicture, portrait: authorPortrait }),
    tags: row.tags ?? [],
    people: peopleOf.get(row.id) ?? [],
    hearts: heartsOf.get(row.id) ?? 0,
    comments: commentsOf.get(row.id) ?? 0,
  }));
}

/** One memory, hidden or not: whoever shows it decides who may see a hidden one. */
export async function getMemory(db: Db, id: string): Promise<MemoryCard | null> {
  const rows = await loadCards(db, eq(memories.id, id), TIME_ORDER, undefined, true);
  return rows[0] ?? null;
}

export type Bucket = { key: number; count: number; thumbs: string[] };

const THUMBS = sql<string[] | null>`(array_agg(${memories.thumbPath} order by ${memories.takenAt} asc nulls last, ${memories.createdAt} asc) filter (where ${memories.thumbPath} is not null))[1:4]`;

/** Each year with memories: how many, and its first few photos. */
export async function yearBuckets(db: Db): Promise<Bucket[]> {
  const rows = await db
    .select({ key: memories.year, count: count(), thumbs: THUMBS })
    .from(memories)
    .where(and(SHOWN, isNotNull(memories.year)))
    .groupBy(memories.year)
    .orderBy(asc(memories.year));
  return rows.map((row) => ({ key: row.key!, count: Number(row.count), thumbs: row.thumbs ?? [] }));
}

/** Each month of a year with memories. Key 0 holds those known only by the year. */
export async function monthBuckets(db: Db, year: number): Promise<Bucket[]> {
  const rows = await db
    .select({ key: sql<number>`coalesce(${memories.month}, 0)`, count: count(), thumbs: THUMBS })
    .from(memories)
    .where(and(SHOWN, eq(memories.year, year)))
    .groupBy(sql`coalesce(${memories.month}, 0)`)
    .orderBy(sql`coalesce(${memories.month}, 0)`);
  return rows.map((row) => ({ key: Number(row.key), count: Number(row.count), thumbs: row.thumbs ?? [] }));
}

export async function undatedCount(db: Db): Promise<number> {
  const rows = await db.select({ n: count() }).from(memories).where(and(SHOWN, isNull(memories.year)));
  return Number(rows[0]?.n ?? 0);
}

export async function totalCount(db: Db): Promise<number> {
  const rows = await db.select({ n: count() }).from(memories).where(SHOWN);
  return Number(rows[0]?.n ?? 0);
}

export function monthMemories(db: Db, year: number, month: number) {
  return loadCards(db, and(eq(memories.year, year), eq(memories.month, month)));
}

export function yearOnlyMemories(db: Db, year: number) {
  return loadCards(db, and(eq(memories.year, year), isNull(memories.month)));
}

export function undatedMemories(db: Db) {
  return loadCards(db, isNull(memories.year), [desc(memories.createdAt)]);
}

export function recentMemories(db: Db, limit = 12) {
  return loadCards(db, undefined, [desc(memories.createdAt), desc(memories.id)], limit);
}

/** Memories from this day and month in earlier years. */
export function onThisDay(db: Db, today = new Date(), limit = 12) {
  return loadCards(
    db,
    and(
      eq(memories.precision, "day"),
      eq(memories.month, today.getMonth() + 1),
      eq(memories.day, today.getDate()),
      ne(memories.year, today.getFullYear()),
    ),
    [desc(memories.year), ...TIME_ORDER.slice(3)],
    limit,
  );
}

/** The memories just before and after one, in time (undated ones by when they were added). */
export async function neighbours(db: Db, id: string): Promise<{ prev: string | null; next: string | null }> {
  const target = await db
    .select({ year: memories.year })
    .from(memories)
    .where(eq(memories.id, id))
    .limit(1);
  if (!target[0]) return { prev: null, next: null };
  const dated = target[0].year !== null;
  const rows = await db
    .select({ id: memories.id })
    .from(memories)
    .where(and(SHOWN, dated ? isNotNull(memories.year) : isNull(memories.year)))
    .orderBy(...(dated ? TIME_ORDER : [desc(memories.createdAt), desc(memories.id)]));
  const index = rows.findIndex((row) => row.id === id);
  return { prev: rows[index - 1]?.id ?? null, next: rows[index + 1]?.id ?? null };
}

/** A memory beside another one in time, as much as "Up close" needs to show it (paths, not addresses). */
export type AroundRow = {
  id: string;
  kind: string;
  title: string | null;
  text: string;
  precision: "day" | "month" | "year" | "none";
  approx: boolean;
  year: number | null;
  month: number | null;
  day: number | null;
  thumbPath: string | null;
  fullPath: string | null;
  width: number | null;
  height: number | null;
};

/** Where a memory stands in time: enough to order it and to count its day (lib/up-close.ts). */
export type TimeRow = { id: string; precision: "day" | "month" | "year" | "none"; year: number | null; month: number | null; day: number | null };

/**
 * The memories around one, in the timeline's order (lib/up-close.ts): dated ones by their time,
 * the undated ones after them, as on the timeline. The whole order is read light (ids and dates);
 * only the few shown around it (`span` on each side) come with their words and pictures.
 */
export async function aroundMemory(
  db: Db,
  id: string,
  span = 4,
  /** Only among these (the selection, for whoever is looking at it: lib/calm-access.ts). */
  within?: SQL,
): Promise<{ rows: TimeRow[]; at: number; shown: AroundRow[]; years: { first: number | null; last: number | null } } | null> {
  const target = await db.select({ year: memories.year }).from(memories).where(eq(memories.id, id)).limit(1);
  if (!target[0]) return null;
  const dated = target[0].year !== null;
  const [rows, years] = await Promise.all([
    db
      .select({ id: memories.id, precision: memories.precision, year: memories.year, month: memories.month, day: memories.day })
      .from(memories)
      .where(and(within ?? SHOWN, dated ? isNotNull(memories.year) : isNull(memories.year)))
      .orderBy(...(dated ? TIME_ORDER : [sql`${memories.takenAt} asc nulls first`, asc(memories.id)])),
    db.select({ first: sql<number | null>`min(${memories.year})`, last: sql<number | null>`max(${memories.year})` }).from(memories).where(within ?? SHOWN),
  ]);
  const at = rows.findIndex((row) => row.id === id);
  if (at < 0) return null;
  const ids = rows.slice(Math.max(0, at - span * 2), at + span * 2 + 1).map((row) => row.id);
  const details = await db
    .select({
      id: memories.id,
      kind: memories.kind,
      title: memories.title,
      text: sql<string>`left(${memories.text}, 240)`,
      precision: memories.precision,
      approx: memories.approx,
      year: memories.year,
      month: memories.month,
      day: memories.day,
      thumbPath: memories.thumbPath,
      fullPath: memories.fullPath,
      width: memories.width,
      height: memories.height,
    })
    .from(memories)
    .where(inArray(memories.id, ids));
  const byId = new Map(details.map((row) => [row.id, row]));
  return { rows, at, shown: ids.flatMap((one) => byId.get(one) ?? []), years: years[0] ?? { first: null, last: null } };
}

export type PersonRow = {
  id: string;
  name: string;
  relation: string | null;
  about: string | null;
  count: number;
  firstYear: number | null;
  lastYear: number | null;
  thumb: string | null;
  /** When the person is a member here: the photo they chose (or Google's), their card's picture. */
  face: string | null;
  /** Their close-up (lib/portrait.ts), and whether it was picked by hand. */
  portrait: string | null;
  portraitManual: boolean;
};

export async function listPeople(db: Db): Promise<PersonRow[]> {
  const rows = await db
    .select({
      id: people.id,
      name: localName(people),
      relation: people.relation,
      about: people.about,
      portrait: people.portrait,
      portraitManual: people.portraitManual,
      count: sql<number>`count(${memories.id})::int`,
      firstYear: sql<number | null>`min(${memories.year})`,
      lastYear: sql<number | null>`max(${memories.year})`,
      thumb: sql<string | null>`(array_agg(${memories.thumbPath} order by ${memories.takenAt} desc nulls last) filter (where ${memories.thumbPath} is not null))[1]`,
      memberPhoto: sql<string | null>`max(${members.photo})`,
      memberPicture: sql<string | null>`max(${members.picture})`,
    })
    .from(people)
    .leftJoin(members, eq(members.personId, people.id))
    .leftJoin(memoryPeople, eq(memoryPeople.personId, people.id))
    .leftJoin(memories, and(eq(memories.id, memoryPeople.memoryId), SHOWN))
    .groupBy(people.id)
    .orderBy(sql`count(${memories.id}) desc`, asc(people.name));
  return rows.map(({ memberPhoto, memberPicture, ...row }) => ({
    ...row,
    count: Number(row.count),
    face: faceUrl({ photo: memberPhoto, picture: memberPicture }),
  }));
}

export async function getPerson(db: Db, id: string) {
  const rows = await db.select().from(people).where(eq(people.id, id)).limit(1);
  return rows[0] ?? null;
}

/**
 * The picture for a person's card, as on the People list: their own photo when they are a member
 * here (or Google's), else the newest photo they are in, else none (an initial is shown).
 */
export async function personPicture(db: Db, personId: string): Promise<{ face: string | null; thumb: string | null; portrait: string | null; portraitManual: boolean }> {
  const [member, latest, own] = await Promise.all([
    db.select({ photo: members.photo, picture: members.picture }).from(members).where(eq(members.personId, personId)).limit(1),
    db
      .select({ thumb: memories.thumbPath })
      .from(memoryPeople)
      .innerJoin(memories, eq(memories.id, memoryPeople.memoryId))
      .where(and(eq(memoryPeople.personId, personId), isNotNull(memories.thumbPath), SHOWN))
      .orderBy(sql`${memories.takenAt} desc nulls last`)
      .limit(1),
    db.select({ portrait: people.portrait, manual: people.portraitManual }).from(people).where(eq(people.id, personId)).limit(1),
  ]);
  return { face: member[0] ? faceUrl(member[0]) : null, thumb: latest[0]?.thumb ?? null, portrait: own[0]?.portrait ?? null, portraitManual: !!own[0]?.manual };
}

export function personMemories(db: Db, personId: string) {
  return loadCards(
    db,
    inArray(
      memories.id,
      db.select({ id: memoryPeople.memoryId }).from(memoryPeople).where(eq(memoryPeople.personId, personId)),
    ),
  );
}

/** The people who appear most often in the same memories as this one. */
export async function oftenTogether(db: Db, personId: string, limit = 8) {
  const other = alias(memoryPeople, "other");
  const rows = await db
    .select({ id: people.id, name: localName(people), count: count() })
    .from(memoryPeople)
    .innerJoin(other, and(eq(other.memoryId, memoryPeople.memoryId), ne(other.personId, memoryPeople.personId)))
    .innerJoin(memories, and(eq(memories.id, memoryPeople.memoryId), SHOWN))
    .innerJoin(people, eq(people.id, other.personId))
    .where(eq(memoryPeople.personId, personId))
    .groupBy(people.id, people.name)
    .orderBy(desc(count()), asc(people.name))
    .limit(limit);
  return rows.map((row) => ({ ...row, count: Number(row.count) }));
}

export async function listPlaces(db: Db) {
  const rows = await db
    .select({
      id: places.id,
      name: localName(places),
      about: places.about,
      lat: places.lat,
      lng: places.lng,
      count: sql<number>`count(${memories.id})::int`,
      firstYear: sql<number | null>`min(${memories.year})`,
      lastYear: sql<number | null>`max(${memories.year})`,
      thumb: sql<string | null>`(array_agg(${memories.thumbPath} order by ${memories.takenAt} desc nulls last) filter (where ${memories.thumbPath} is not null))[1]`,
    })
    .from(places)
    .leftJoin(memories, and(eq(memories.placeId, places.id), SHOWN))
    .groupBy(places.id)
    .orderBy(sql`count(${memories.id}) desc`, asc(places.name));
  return rows.map((row) => ({ ...row, count: Number(row.count) }));
}

export async function getPlace(db: Db, id: string) {
  const rows = await db.select().from(places).where(eq(places.id, id)).limit(1);
  return rows[0] ?? null;
}

export function placeMemories(db: Db, placeId: string) {
  return loadCards(db, eq(memories.placeId, placeId));
}

export async function allPeopleAndPlaces(db: Db) {
  const [ppl, plc] = await Promise.all([
    db.select({ id: people.id, name: localName(people), relation: people.relation }).from(people).orderBy(asc(people.name)),
    db.select({ id: places.id, name: localName(places) }).from(places).orderBy(asc(places.name)),
  ]);
  return { people: ppl, places: plc };
}

export async function getSettings(db: Db) {
  const rows = await db.select().from(settings).where(eq(settings.id, 1)).limit(1);
  return rows[0] ?? null;
}

/**
 * A memory's comments, oldest first. For someone who sees only the selection (`forSelection`),
 * only those written for everyone and their own personal ones (lib/calm.ts).
 */
export async function memoryComments(db: Db, memoryId: string, forSelection?: { viewerId: string }) {
  const rows = await db
    .select({
      id: comments.id,
      text: comments.text,
      createdAt: comments.createdAt,
      editedAt: comments.editedAt,
      personal: comments.personal,
      memberId: comments.memberId,
      memberName: localMemberName(),
      memberPhoto: members.photo,
      memberPicture: members.picture,
      memberPortrait: cardPortrait,
    })
    .from(comments)
    .leftJoin(members, eq(members.id, comments.memberId))
    .where(
      forSelection
        ? and(eq(comments.memoryId, memoryId), sql`(${comments.personal} = false or ${comments.memberId} = ${forSelection.viewerId})`)
        : eq(comments.memoryId, memoryId),
    )
    .orderBy(asc(comments.createdAt));
  // Who left a heart on each comment: names, never a count.
  const heartRows = rows.length
    ? await db
        .select({ commentId: commentHearts.commentId, id: members.id, name: localMemberName() })
        .from(commentHearts)
        .innerJoin(members, eq(members.id, commentHearts.memberId))
        .where(inArray(commentHearts.commentId, rows.map((row) => row.id)))
        .orderBy(asc(commentHearts.createdAt))
    : [];
  const heartsOf = new Map<string, { id: string; name: string }[]>();
  for (const row of heartRows) heartsOf.set(row.commentId, [...(heartsOf.get(row.commentId) ?? []), { id: row.id, name: row.name }]);
  return rows.map(({ memberPhoto, memberPicture, memberPortrait, ...row }) => ({
    ...row,
    memberFace: faceUrl({ photo: memberPhoto, picture: memberPicture, portrait: memberPortrait }),
    hearts: heartsOf.get(row.id) ?? [],
  }));
}

/** Who left a heart on a memory: names, never a count. */
export async function heartNames(db: Db, memoryId: string): Promise<{ id: string; name: string }[]> {
  return db
    .select({ id: members.id, name: localMemberName() })
    .from(hearts)
    .innerJoin(members, eq(members.id, hearts.memberId))
    .where(eq(hearts.memoryId, memoryId))
    .orderBy(asc(hearts.createdAt));
}
