import "server-only";
import { asc, eq } from "drizzle-orm";
import { cookies } from "next/headers";
import type { Db } from "@/lib/db/client";
import { hearts, members } from "@/lib/db/schema";
import type { Lang } from "@/lib/dates";
import { loadCards } from "@/lib/memories";
import { maybeTranslated, mediaUrl } from "@/lib/page";
import { googleMapsUrl } from "@/lib/maps";
import { parseVideoUrl } from "@/lib/video";
import type { TimeItem, TimeLevel } from "@/lib/time-item";

/** The zoom the reader last chose (components/TimeCanvas.tsx keeps it in a cookie), so a page drawn again opens at it. */
export const ZOOM_COOKIE = "memory_zoom";

export async function savedZoom(): Promise<TimeLevel> {
  const value = Number((await cookies()).get(ZOOM_COOKIE)?.value);
  return value === 0 || value === 1 || value === 2 || value === 3 ? value : 1;
}

/**
 * Every memory for the timeline, in the reader's language where a translation is kept (the
 * missing ones are made after the page has gone out), with what its sheet shows: the people, the
 * place with Google Maps, who added it, the hearts by name and the number of comments.
 */
export async function timeItems(db: Db, lang: Lang): Promise<TimeItem[]> {
  const [cards, heartRows] = await Promise.all([
    loadCards(db, undefined).then((list) => maybeTranslated(db, list, lang, true)),
    db
      .select({ memoryId: hearts.memoryId, id: members.id, name: members.name })
      .from(hearts)
      .innerJoin(members, eq(members.id, hearts.memberId))
      .orderBy(asc(hearts.createdAt)),
  ]);
  const heartsOf = new Map<string, { id: string; name: string }[]>();
  for (const row of heartRows) heartsOf.set(row.memoryId, [...(heartsOf.get(row.memoryId) ?? []), { id: row.id, name: row.name }]);

  return cards.map((card) => {
    const video = card.kind === "video" ? parseVideoUrl(card.videoUrl) : null;
    return {
      id: card.id,
      memoryId: card.id,
      kind: card.kind,
      title: card.title,
      text: card.text,
      precision: card.precision,
      approx: card.approx,
      year: card.year,
      month: card.month,
      day: card.day,
      thumb: card.kind === "photo" ? mediaUrl(card.thumbPath) : (video?.thumbUrl ?? null),
      full: card.kind === "photo" ? mediaUrl(card.fullPath ?? card.thumbPath) : (video?.thumbUrl ?? null),
      ratio: card.width && card.height ? card.width / card.height : card.kind === "video" ? 16 / 9 : 1,
      people: card.people,
      place: card.placeName
        ? { name: card.placeName, maps: googleMapsUrl({ lat: card.lat, lng: card.lng, name: card.placeOriginal ?? card.placeName }) }
        : null,
      author: card.authorName ? { name: card.authorName, face: card.authorFace } : null,
      hearts: heartsOf.get(card.id) ?? [],
      comments: card.comments,
      sim: false,
    };
  });
}
