import { asc, count, desc, eq, inArray, sql } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import { members, memories, slideshowItems, slideshows } from "@/lib/db/schema";
import { loadCards, type MemoryCard } from "@/lib/memories";

export type ShowRow = {
  id: string;
  title: string;
  createdBy: string | null;
  authorName: string | null;
  updatedAt: Date;
  count: number;
  cover: string | null;
};

/** All slideshows, the newest change first, with their first photo. */
export async function listShows(db: Db): Promise<ShowRow[]> {
  const rows = await db
    .select({
      id: slideshows.id,
      title: slideshows.title,
      createdBy: slideshows.createdBy,
      authorName: members.name,
      updatedAt: slideshows.updatedAt,
      count: sql<number>`count(${slideshowItems.memoryId})::int`,
      cover: sql<string | null>`(array_agg(${memories.thumbPath} order by ${slideshowItems.position}) filter (where ${memories.thumbPath} is not null))[1]`,
    })
    .from(slideshows)
    .leftJoin(members, eq(members.id, slideshows.createdBy))
    .leftJoin(slideshowItems, eq(slideshowItems.slideshowId, slideshows.id))
    .leftJoin(memories, eq(memories.id, slideshowItems.memoryId))
    .groupBy(slideshows.id, members.name)
    .orderBy(desc(slideshows.updatedAt));
  return rows.map((row) => ({ ...row, count: Number(row.count) }));
}

export type Slide = { card: MemoryCard; caption: string | null };

export async function getShow(db: Db, id: string) {
  const rows = await db.select().from(slideshows).where(eq(slideshows.id, id)).limit(1);
  const show = rows[0];
  if (!show) return null;
  const items = await db
    .select({ memoryId: slideshowItems.memoryId, caption: slideshowItems.caption })
    .from(slideshowItems)
    .where(eq(slideshowItems.slideshowId, id))
    .orderBy(asc(slideshowItems.position));
  const cards = items.length ? await loadCards(db, inArray(memories.id, items.map((item) => item.memoryId))) : [];
  const byId = new Map(cards.map((card) => [card.id, card]));
  const slides: Slide[] = items
    .map((item) => ({ card: byId.get(item.memoryId)!, caption: item.caption }))
    .filter((slide) => slide.card);
  return { show, slides };
}

/** What can go into a slideshow: photos and stories (videos play on their own sites). */
export function slideCandidates(db: Db) {
  return loadCards(db, inArray(memories.kind, ["photo", "story"]));
}

export async function showCount(db: Db): Promise<number> {
  const rows = await db.select({ n: count() }).from(slideshows);
  return Number(rows[0]?.n ?? 0);
}
