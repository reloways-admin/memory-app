/**
 * Finding people in the photos by their faces (app/face-actions.ts, components/faces/FaceFinder.tsx).
 * The browser of whoever looks finds the faces on each photo and turns each into a pattern of 128
 * numbers (lib/face-browser.ts). Only the patterns and where the faces are come here; the photos
 * never go anywhere else. A member says who a face is; faces whose pattern is near the faces already
 * named for someone are suggested for them, the nearest first, and nothing is named without a yes.
 */

/** How many numbers a face pattern has. */
export const PATTERN_LENGTH = 128;

/**
 * Two patterns nearer than this are taken as the same person. The library's own guide is 0.6; a
 * little stricter, since every suggestion is still a question.
 */
export const SAME_FACE = 0.55;

/** How many faces must be named for someone before suggestions are made for them. */
export const FACES_TO_LEARN = 3;

/** Where a face is on a photo, as parts of its width and height (0 to 1). */
export type FaceBox = { x: number; y: number; w: number; h: number };

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** A pattern as the browser makes it: 128 small numbers. */
export function validPattern(value: unknown): value is number[] {
  return Array.isArray(value) && value.length === PATTERN_LENGTH && value.every((n) => finite(n) && Math.abs(n) <= 2);
}

/** A box that lies on the photo and has a size. */
export function validBox(value: unknown): value is FaceBox {
  if (!value || typeof value !== "object") return false;
  const { x, y, w, h } = value as Record<string, unknown>;
  if (![x, y, w, h].every(finite)) return false;
  const [bx, by, bw, bh] = [x, y, w, h] as number[];
  return bx >= 0 && by >= 0 && bw > 0 && bh > 0 && bx + bw <= 1.001 && by + bh <= 1.001;
}

/** How far apart two patterns are (0 the same; under SAME_FACE most likely the same person). */
export function distance(a: number[], b: number[]): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

/**
 * The faces nearest to the ones already named for someone: each face's distance is to the nearest
 * of theirs. Only those within `within`, the nearest first, at most `limit`.
 */
export function nearestFaces<T extends { pattern: number[] }>(named: number[][], faces: T[], limit: number, within = SAME_FACE): (T & { distance: number })[] {
  if (named.length === 0) return [];
  return faces
    .map((face) => ({ ...face, distance: Math.min(...named.map((pattern) => distance(pattern, face.pattern))) }))
    .filter((face) => face.distance <= within)
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit);
}

/**
 * A square around a face with room for the head and some of the photo, for showing just that face
 * (CSS background size and position, in percent), on a photo `width` by `height`.
 */
export function faceCrop(box: FaceBox, width: number, height: number, room = 2.2): { size: number; x: number; y: number } {
  const W = Math.max(1, width);
  const H = Math.max(1, height);
  const side = Math.min(W, H, Math.max(box.w * W, box.h * H) * room);
  const cx = (box.x + box.w / 2) * W;
  const cy = (box.y + box.h / 2) * H;
  const left = Math.min(Math.max(cx - side / 2, 0), W - side);
  const top = Math.min(Math.max(cy - side / 2, 0), H - side);
  const at = (start: number, whole: number) => (whole - side > 0.5 ? (start / (whole - side)) * 100 : 50);
  return { size: (W / side) * 100, x: at(left, W), y: at(top, H) };
}
