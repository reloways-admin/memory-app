/**
 * The memory beside the timeline, on a computer (components/SidePeek.tsx): the timeline steps aside
 * and stays in view, nothing darkens, and the memory's own page (app/m/[id]) opens in a frame beside
 * it, in its narrow form (`?peek=1`, components/UpClose.tsx). The frame and the page talk by messages.
 */

/** Wide enough for the timeline and the memory side by side, with a mouse (not a tablet held in the hand). */
export const PEEK_MEDIA = "(min-width: 1120px) and (pointer: fine)";

/** The memory's page in its narrow form, for the frame. */
export const peekHref = (id: string) => `/m/${encodeURIComponent(id)}?peek=1`;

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
