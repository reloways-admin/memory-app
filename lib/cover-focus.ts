/**
 * Where the main photo sits in its frame on the home page (settings.coverFocus): an admin drags it
 * (components/CoverPhoto.tsx) and the place keeps the point, in percent of what is left over on each
 * side, the way CSS object-position reads it. One point serves every screen: a computer's wide frame
 * shows a band of the photo's height, a phone's tall one a band of its width.
 */

export type Focus = { x: number; y: number };

/** Until someone moves it: the middle across, held at the top (a portrait's face is near the top). */
export const DEFAULT_FOCUS: Focus = { x: 50, y: 0 };

const clamp = (n: number) => Math.min(100, Math.max(0, Math.round(n * 10) / 10));

/** The kept point, or the default when there is none or it is not a point. */
export function focusOf(value: unknown): Focus {
  if (!value || typeof value !== "object") return DEFAULT_FOCUS;
  const { x, y } = value as { x?: unknown; y?: unknown };
  if (typeof x !== "number" || typeof y !== "number" || !Number.isFinite(x) || !Number.isFinite(y)) return DEFAULT_FOCUS;
  return { x: clamp(x), y: clamp(y) };
}

export const objectPosition = (focus: Focus) => `${focus.x}% ${focus.y}%`;

/** How much of the photo is left outside the box, in pixels, when it covers the box (object-fit: cover). */
export function overflowOf(photo: { w: number; h: number }, box: { w: number; h: number }): Focus {
  if (photo.w <= 0 || photo.h <= 0 || box.w <= 0 || box.h <= 0) return { x: 0, y: 0 };
  const scale = Math.max(box.w / photo.w, box.h / photo.h);
  return { x: Math.max(0, photo.w * scale - box.w), y: Math.max(0, photo.h * scale - box.h) };
}

/**
 * The point after the photo was dragged by (dx, dy) pixels from where it was: dragging it down shows
 * more of its top, so the point moves up. A side with nothing left over does not move.
 */
export function dragged(from: Focus, dx: number, dy: number, overflow: Focus): Focus {
  return {
    x: overflow.x > 0 ? clamp(from.x - (dx / overflow.x) * 100) : from.x,
    y: overflow.y > 0 ? clamp(from.y - (dy / overflow.y) * 100) : from.y,
  };
}

export const sameFocus = (a: Focus, b: Focus) => a.x === b.x && a.y === b.y;
