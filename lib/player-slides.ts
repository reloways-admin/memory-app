import "server-only";
import type { PlayerSlide } from "@/components/shows/ShowPlayer";
import { formatDate, type Lang } from "@/lib/dates";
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
