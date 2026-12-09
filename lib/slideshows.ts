import { and, asc, count, desc, eq, exists, inArray, isNotNull, or, sql, type SQL } from "drizzle-orm";
import type { Db } from "@/lib/db/client";
import type { Viewer } from "@/lib/auth";
import { members, memories, slideshowItems, slideshowPeople, slideshows } from "@/lib/db/schema";
import { localMemberName } from "@/lib/local-names";
import { loadCards, SHOWN, type MemoryCard } from "@/lib/memories";

export type ShowRow = {
  id: string;
  title: string;
  createdBy: string | null;
  authorName: string | null;
  updatedAt: Date;
  /** The slides played: the first one counts twice when it closes the show too. */
  count: number;
  cover: string | null;
  visibility: string;
};

export type Visibility = "private" | "chosen" | "all";

/**
 * Who may see a slideshow (lib/db/schema.ts, slideshows.visibility): everyone when it is "all";
 * otherwise only its maker, and with "chosen" also the members its maker chose. No admin sees a
 * private one: it is the maker's until they open it.
 */
function visibleTo(memberId: string): SQL {
  return or(
    eq(slideshows.visibility, "all"),
    eq(slideshows.createdBy, memberId),
    and(
      eq(slideshows.visibility, "chosen"),
      exists(sql`(select 1 from ${slideshowPeople} where ${slideshowPeople.slideshowId} = ${slideshows.id} and ${slideshowPeople.memberId} = ${memberId})`),
    ),
  )!;
}

/** What a member may do with one slideshow: see it, change it, and (its maker) decide who sees it. */
export async function showAccess(
  db: Db,
  show: { id: string; createdBy: string | null; visibility: string },
  viewer: Pick<Viewer, "id" | "role">,
): Promise<{ see: boolean; edit: boolean; owner: boolean }> {
  const owner = show.createdBy === viewer.id;
  const admin = viewer.role === "owner" || viewer.role === "admin";
  let chosen = false;
  if (!owner && show.visibility === "chosen") {
    const rows = await db
      .select({ id: slideshowPeople.memberId })
      .from(slideshowPeople)
      .where(and(eq(slideshowPeople.slideshowId, show.id), eq(slideshowPeople.memberId, viewer.id)))
      .limit(1);
    chosen = rows.length > 0;
  }
  return {
    see: owner || show.visibility === "all" || chosen,
    edit: owner || chosen || (show.visibility === "all" && admin) || (!show.createdBy && admin),
    owner: owner || (!show.createdBy && admin),
  };
}

/** The members chosen to see and work on a slideshow. */
export async function showPeople(db: Db, id: string): Promise<string[]> {
  const rows = await db.select({ id: slideshowPeople.memberId }).from(slideshowPeople).where(eq(slideshowPeople.slideshowId, id));
  return rows.map((row) => row.id);
}

/** The slideshows this member may see, the newest change first, with their first photo. */
export async function listShows(db: Db, viewer: { id: string }): Promise<ShowRow[]> {
  const rows = await db
    .select({
      id: slideshows.id,
      title: slideshows.title,
      createdBy: slideshows.createdBy,
      authorName: localMemberName(),
      updatedAt: slideshows.updatedAt,
      count: sql<number>`count(${memories.id})::int`,
      closes: sql<boolean>`coalesce(${slideshows.firstId} = ${slideshows.lastId}, false)`,
      cover: sql<string | null>`(array_agg(${memories.thumbPath} order by ${slideshowItems.position}) filter (where ${memories.thumbPath} is not null))[1]`,
      visibility: slideshows.visibility,
    })
    .from(slideshows)
    .leftJoin(members, eq(members.id, slideshows.createdBy))
    .leftJoin(slideshowItems, eq(slideshowItems.slideshowId, slideshows.id))
    .leftJoin(memories, and(eq(memories.id, slideshowItems.memoryId), SHOWN))
    .where(visibleTo(viewer.id))
    .groupBy(slideshows.id, members.id)
    .orderBy(desc(slideshows.updatedAt));
  return rows.map(({ closes, ...row }) => ({ ...row, count: Number(row.count) + (closes && Number(row.count) > 0 ? 1 : 0) }));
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

/**
 * What can go into a slideshow: photos, stories, and videos kept here (they move for a few seconds,
 * lib/show-movement.ts). Videos only linked from another site play there, not in a slideshow.
 */
export function slideCandidates(db: Db) {
  return loadCards(db, or(inArray(memories.kind, ["photo", "story"]), and(eq(memories.kind, "video"), isNotNull(memories.videoPath))));
}

export async function showCount(db: Db, viewer: { id: string }): Promise<number> {
  const rows = await db.select({ n: count() }).from(slideshows).where(visibleTo(viewer.id));
  return Number(rows[0]?.n ?? 0);
}
