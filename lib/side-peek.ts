/**
 * The memory beside the timeline, on a computer (components/SidePeek.tsx): the timeline steps aside
 * and stays in view, nothing darkens, and the memory's own page (app/m/[id]) opens in a frame beside
 * it, in its narrow form (`?peek=1`, components/UpClose.tsx). The frame and the page talk by messages.
 */

/** Wide enough for the timeline and the memory side by side, with a mouse (not a tablet held in the hand). */
export const PEEK_MEDIA = "(min-width: 1120px) and (pointer: fine)";

/**
 * A note written to them on the wall stands on the timeline as "note-" and its own id (lib/time.ts:
 * noteItems); it opens beside the timeline too, on its own page (app/notes/[id]).
 */
export const isNoteId = (id: string) => id.startsWith("note-");

/** A memory's or a note's own page, as a full page. */
export const pageHref = (id: string) => (isNoteId(id) ? `/notes/${encodeURIComponent(id.slice(5))}` : `/m/${encodeURIComponent(id)}`);

/** The memory's (or the note's) page in its narrow form, for the frame. */
export const peekHref = (id: string) => `${pageHref(id)}?peek=1`;

/**
 * Asked from outside the timeline (the newest words at the top of the home page, all of them at its
 * end): open this memory or note beside the timeline. The timeline answers by setting `handled`; with
 * no timeline here (or on a phone), the link goes to its page as before.
 */
export const PEEK_EVENT = "memory-peek";
/** `from`: the id of what was tapped, marked while it is on show (the timeline does not move to it). */
export type PeekAsk = { id: string; from: string; handled: boolean };

/**
 * On a phone, opened from outside the timeline (the newest words at the top, all of them at the
 * end): the way back comes to what was tapped, not to the same memory on the timeline.
 */
const SPOT_KEY = "memory:spot";
export function keepSpot(elementId: string): void {
  try {
    window.sessionStorage.setItem(SPOT_KEY, JSON.stringify({ id: elementId, at: Date.now() }));
  } catch {
    // Without session storage the way back goes where the timeline takes it.
  }
}
export function dropSpot(): void {
  try {
    window.sessionStorage.removeItem(SPOT_KEY);
  } catch {
    // Nothing kept.
  }
}
/** What was tapped, if it was less than half an hour ago (once: it is forgotten here). */
export function takeSpot(): string | null {
  try {
    const raw = window.sessionStorage.getItem(SPOT_KEY);
    window.sessionStorage.removeItem(SPOT_KEY);
    const spot = raw ? (JSON.parse(raw) as { id?: unknown; at?: unknown }) : null;
    return spot && typeof spot.id === "string" && typeof spot.at === "number" && Date.now() - spot.at < 30 * 60 * 1000 ? spot.id : null;
  } catch {
    return null;
  }
}

/**
 * A story opened from its first lines ("Read on") shows all its words at once on its page (components/
 * UpCloseParts.tsx: Expandable); opened another way (a shared link), its first part, with "Read all".
 */
const READ_ALL_KEY = "memory-read-all";
export function markReadAll(id: string): void {
  try {
    window.sessionStorage.setItem(READ_ALL_KEY, id);
  } catch {
    // Without session storage it opens with "Read all".
  }
}
export function takeReadAll(id: string): boolean {
  try {
    if (window.sessionStorage.getItem(READ_ALL_KEY) !== id) return false;
    window.sessionStorage.removeItem(READ_ALL_KEY);
    return true;
  } catch {
    return false;
  }
}

export type PeekMessage =
  /** Frame → page: this memory is on show now (the first one, or one moved to inside the frame). */
  | { type: "peek-at"; id: string }
  /** Frame → page: Esc or "out" inside the frame: close the panel. */
  | { type: "peek-close" }
  /** Frame → page: a link that leads out of the memory (a person, a place, editing): the page goes there. */
  | { type: "peek-go"; href: string }
  /** Page → frame: show this memory (another one tapped on the timeline). */
  | { type: "peek-open"; id: string }
  /** Page → frame: ← or → pressed on the page, to move through time as inside the frame. */
  | { type: "peek-key"; key: "ArrowLeft" | "ArrowRight" };

/** A message from the other side, if it is one of ours. */
export function peekMessage(data: unknown): PeekMessage | null {
  if (!data || typeof data !== "object" || typeof (data as { type?: unknown }).type !== "string") return null;
  const message = data as PeekMessage;
  return message.type.startsWith("peek-") ? message : null;
}
