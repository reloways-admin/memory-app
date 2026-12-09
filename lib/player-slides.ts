import "server-only";
import type { PlayerSlide } from "@/components/shows/ShowPlayer";
import type { Db } from "@/lib/db/client";
import { formatDate, type Lang } from "@/lib/dates";
import { getMemory } from "@/lib/memories";
import { mediaUrl } from "@/lib/page";
import type { Slide } from "@/lib/slideshows";

/** The slides as the player and the video show them: the shown copy of each photo, its words, date and people. */
export function playerSlides(slides: Slide[], lang: Lang): PlayerSlide[] {
  return slides.map(({ card, caption }) => ({
    id: card.id,
    kind: card.kind === "story" ? "story" : "photo",
    src: mediaUrl(card.fullPath),
    title: card.title,
    words: caption ?? [card.kind === "photo" ? card.title : null, card.text].filter(Boolean).join(" · "),
    date: formatDate(card, lang),
    people: card.people.map((person) => person.name).join(", "),
  }));
}

/**
 * The slides with the first one again at the end when the slideshow is pinned to open and close
 * with it (saved once, first: app/actions.ts saveShow). The repeat has its own id for the player.
 */
export function withClosing(slides: PlayerSlide[], show: { firstId: string | null; lastId: string | null }): PlayerSlide[] {
  const opener = slides[0];
  if (!opener || !show.firstId || show.firstId !== show.lastId || opener.id !== show.firstId) return slides;
  return [...slides, { ...opener, id: `${opener.id}:end` }];
}

/**
 * What the opening card shows besides the title: the slideshow's own words, and the place's main
 * photo (the one on top of the home page) when the slideshow asks for it and it is a photo that
 * is not hidden. Everyone who may see the slideshow may see that photo (lib/media-access.ts).
 */
export async function showOpening(
  db: Db,
  show: { opening: string | null; openingPhoto: boolean },
  coverMemoryId: string | null,
): Promise<{ words: string | null; photo: string | null }> {
  const cover = show.openingPhoto && coverMemoryId ? await getMemory(db, coverMemoryId) : null;
  return {
    words: show.opening?.trim() || null,
    photo: cover && !cover.hiddenAt && cover.kind === "photo" ? mediaUrl(cover.fullPath) : null,
  };
}
