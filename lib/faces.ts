/**
 * Finding people in the photos by their faces (app/face-actions.ts, components/faces/FaceFinder.tsx).
 * The browser of whoever looks finds the faces on each photo and turns each into a pattern of 128
 * numbers (lib/face-browser.ts). Only the patterns and where the faces are come here; the photos
 * never go anywhere else. A member says who a face is; faces whose pattern is near the faces already
 * named for someone are suggested for them, the nearest first, and nothing is named without a yes,
 * except what an admin asks the site to mark by itself (sureFaces), which stays open to checking.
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

/**
 * How sure the finder must have been that it found a face (its score, 0 to 1) for that face to be
 * asked about or marked by itself. The finder keeps anything from 0.5; below this it is often a
 * tree, a dog or a shadow. A face below it can still be named by hand on its photo.
 */
export const MIN_FACE_SCORE = 0.7;

/** Whether a found face is clear enough to ask about (faces found before scores were kept count). */
export function clearFace(score: number | null | undefined): boolean {
  return score === null || score === undefined || score >= MIN_FACE_SCORE;
}

/**
 * Marking without asking (an admin presses it, app/face-actions.ts): a face is sure enough only when
 * many of the faces named for them by hand are nearer than SURE_FACE, much stricter than a
 * suggestion: at least SURE_VOTES, and at least SURE_SHARE of all of them, so a few wrong yeses among
 * many (someone else in a photo of two) can't make that someone's faces count. Only once AUTO_AFTER
 * faces were named for them by hand.
 */
export const SURE_FACE = 0.45;
export const SURE_VOTES = 3;
export const SURE_SHARE = 0.1;
export const AUTO_AFTER = 10;

/** How many of the faces named by hand must be near for a face to be sure. */
export function votesNeeded(own: number): number {
  return Math.max(SURE_VOTES, Math.ceil(own * SURE_SHARE));
}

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
 * of theirs. Only those within `within`, and none nearer to a face named for someone else
 * (`others`): that face is more likely theirs. The nearest first, at most `limit`.
 */
export function nearestFaces<T extends { pattern: number[] }>(named: number[][], faces: T[], limit: number, within = SAME_FACE, others: number[][] = []): (T & { distance: number })[] {
  if (named.length === 0) return [];
  return faces
    .map((face) => ({ ...face, distance: Math.min(...named.map((pattern) => distance(pattern, face.pattern))) }))
    .filter((face) => face.distance <= within)
    .filter((face) => !others.some((pattern) => distance(pattern, face.pattern) < face.distance))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit);
}

/**
 * The faces sure enough to be named for someone without asking: near (SURE_FACE) at least
 * votesNeeded of the faces named for them by hand (`own`), and nearer to theirs than to any face named for
 * someone else (`others`). At most one face a photo (the nearest), and none on a photo where a face is
 * theirs already (`theirPhotos`). The nearest first.
 */
export function sureFaces<T extends { memoryId: string; pattern: number[] }>(own: number[][], others: number[][], open: T[], theirPhotos: Set<string>): (T & { distance: number })[] {
  if (own.length < AUTO_AFTER) return [];
  const needed = votesNeeded(own.length);
  const best = new Map<string, T & { distance: number }>();
  for (const face of open) {
    if (theirPhotos.has(face.memoryId)) continue;
    let near = 0;
    let nearest = Infinity;
    for (const pattern of own) {
      const d = distance(pattern, face.pattern);
      if (d <= SURE_FACE) near += 1;
      if (d < nearest) nearest = d;
    }
    if (near < needed) continue;
    if (others.some((pattern) => distance(pattern, face.pattern) <= nearest)) continue;
    const had = best.get(face.memoryId);
    if (!had || nearest < had.distance) best.set(face.memoryId, { ...face, distance: nearest });
  }
  return [...best.values()].sort((a, b) => a.distance - b.distance);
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

/**
 * Where a face lies inside its square crop (faceCrop), in percent of the square, so a frame can show
 * which face a question is about when the square holds more than one.
 */
export function frameInCrop(box: FaceBox, width: number, height: number, crop: { size: number; x: number; y: number }): { left: number; top: number; width: number; height: number } {
  const imgW = crop.size / 100;
  const imgH = imgW * (Math.max(1, height) / Math.max(1, width));
  const offX = (1 - imgW) * (crop.x / 100);
  const offY = (1 - imgH) * (crop.y / 100);
  return { left: (offX + box.x * imgW) * 100, top: (offY + box.y * imgH) * 100, width: box.w * imgW * 100, height: box.h * imgH * 100 };
}
