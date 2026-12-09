import { MESSAGES } from "@/lib/i18n/messages";

/** The names a slideshow gets when it is made without one, in every language ("מצגת"), and the empty one. */
const GIVEN = new Set<string>([...Object.values(MESSAGES).map((messages) => messages.shows.newTitle), "—"]);

/**
 * The slideshow's own title, or null while it still has the name it got when it was made: that one
 * is only a label for the list, never written on the opening card (lib/show-video.ts, openingOf).
 */
export function ownTitle(title: string): string | null {
  const own = title.trim();
  return own && !GIVEN.has(own) ? own : null;
}
