/**
 * Finding people in the photos by their faces (app/face-actions.ts, components/faces/FaceFinder.tsx).
 * This site's own server finds the faces on each photo and turns each into a pattern of 512 numbers
 * (lib/face-server.ts, lib/face-job.ts): when a photo is added (app/api/faces/look) or, for the
 * others, a few minutes later. The photos never go anywhere else. A member says who a face is; faces
 * whose pattern is near the faces already named for someone are suggested for them, the nearest
 * first, and nothing is named without a yes, except what the site is sure of: filled in when photos
 * are added (recognise), or marked when an admin asks (sureFaces), and both stay open to checking.
 */

/** How many numbers a face pattern has (lib/face-model.ts). */
export { PATTERN_LENGTH } from "./face-model";

/**
 * Two patterns nearer than this are asked about as the same person. Patterns have length 1, and the
 * distance is one minus their cosine: 0 the same, about 0.15 to 0.3 the same person in clear photos,
 * 0.8 and more two strangers. Asking is cheap, so this is loose; every suggestion is still a question.
 */
export const SAME_FACE = 0.55;

/** How many faces must be named for someone before suggestions are made for them. */
export const FACES_TO_LEARN = 3;

/**
 * How sure the finder must have been that it found a face (its score, 0 to 1) for that face to be
 * asked about, grouped or named by itself. The finder keeps anything from 0.6 (lib/face-model.ts:
 * KEEP_SCORE); real faces mostly score 0.87 to 0.96, and below 0.8 it is more often a necklace, a
 * pattern on a shirt or a statue. A face below it can still be named by hand on its photo.
 */
export const MIN_FACE_SCORE = 0.8;

/** Whether a found face is clear enough to ask about (faces kept without a score count). */
export function clearFace(score: number | null | undefined): boolean {
  return score === null || score === undefined || score >= MIN_FACE_SCORE;
}

/**
 * Naming without asking (when photos are added, and when an admin presses it): a face is sure enough
 * only when many of the faces named for them by hand are nearer than SURE_FACE, much stricter than a
 * suggestion: at least SURE_VOTES, and at least SURE_SHARE of all of them, so a few wrong yeses among
 * many (someone else in a photo of two) can't make that someone's faces count; and when no face
 * named for anyone else is as near. Only once AUTO_AFTER faces were named for them by hand.
 */
export const SURE_FACE = 0.4;
export const SURE_VOTES = 3;
export const SURE_SHARE = 0.1;
export const AUTO_AFTER = 10;

/** How many photos being added are looked at for faces in one go (app/api/faces/look; about half a second each). */
export const LOOK_AT_ONCE = 4;

/** How many faces of each person are compared with at most when photos are added: the latest named. */
export const KNOWN_EACH = 300;

/** How many of the faces named by hand must be near for a face to be sure. */
export function votesNeeded(own: number): number {
  return Math.max(SURE_VOTES, Math.ceil(own * SURE_SHARE));
}

/** Where a face is on a photo, as parts of its width and height (0 to 1). */
export type FaceBox = { x: number; y: number; w: number; h: number };

/**
 * The unnamed faces that are only a part of a bigger face beside them, such as an ear, a cheek or a
 * chin (the finder's own mistakes), next to a face at least four times their size that is clear or
 * named: mostly inside it, or, when not clear themselves (below MIN_FACE_SCORE), just touching it.
 * They are left off the photo's faces page and out of the questions; nothing is deleted.
 */
export function strayFaces(list: { id: string; box: FaceBox; personId: string | null; score: number | null }[]): Set<string> {
  const out = new Set<string>();
  for (const face of list) {
    if (face.personId) continue;
    const { x, y, w, h } = face.box;
    const area = w * h;
    if (!(area > 0)) continue;
    const beside = list.some((other) => {
      if (other.id === face.id || !(other.personId || clearFace(other.score)) || other.box.w * other.box.h < area * 4) return false;
      const inside = Math.max(0, Math.min(x + w, other.box.x + other.box.w) - Math.max(x, other.box.x)) * Math.max(0, Math.min(y + h, other.box.y + other.box.h) - Math.max(y, other.box.y));
      if (inside >= area * 0.6) return true;
      if (clearFace(face.score)) return false;
      // A little room around the small box, so one that just touches the bigger face counts too.
      const padX = w * 0.15;
      const padY = h * 0.15;
      return x - padX < other.box.x + other.box.w && other.box.x < x + w + padX && y - padY < other.box.y + other.box.h && other.box.y < y + h + padY;
    });
    if (beside) out.add(face.id);
  }
  return out;
}

const finite = (value: unknown): value is number => typeof value === "number" && Number.isFinite(value);

/** A box that lies on the photo and has a size. */
export function validBox(value: unknown): value is FaceBox {
  if (!value || typeof value !== "object") return false;
  const { x, y, w, h } = value as Record<string, unknown>;
  if (![x, y, w, h].every(finite)) return false;
  const [bx, by, bw, bh] = [x, y, w, h] as number[];
  return bx >= 0 && by >= 0 && bw > 0 && bh > 0 && bx + bw <= 1.001 && by + bh <= 1.001;
}

/** A pattern: its numbers, as kept (lib/face-model.ts: decodePattern). */
export type Pattern = ArrayLike<number>;

/** How far apart two patterns are: one minus their cosine (0 the same; under SAME_FACE most likely the same person). */
export function distance(a: Pattern, b: Pattern): number {
  let dot = 0;
  const n = Math.min(a.length, b.length);
  for (let i = 0; i < n; i++) dot += a[i] * b[i];
  return 1 - dot;
}

/** The nearest of some patterns (Infinity when there are none). */
function nearestOf(pattern: Pattern, list: Pattern[]): number {
  let best = Infinity;
  for (const other of list) {
    const d = distance(pattern, other);
    if (d < best) best = d;
  }
  return best;
}

/**
 * The faces nearest to the ones already named for someone: each face's distance is to the nearest
 * of theirs. Only those within `within`, and none nearer to a face named for someone else
 * (`others`): that face is more likely that person's. The nearest first, at most `limit`.
 */
export function nearestFaces<T extends { pattern: Pattern }>(named: Pattern[], faces: T[], limit: number, within = SAME_FACE, others: Pattern[] = []): (T & { distance: number })[] {
  if (named.length === 0) return [];
  return faces
    .map((face) => ({ ...face, distance: nearestOf(face.pattern, named) }))
    .filter((face) => face.distance <= within)
    .filter((face) => !others.some((pattern) => distance(pattern, face.pattern) < face.distance))
    .sort((a, b) => a.distance - b.distance)
    .slice(0, limit);
}

/** How near a face is to someone's faces named by hand: the nearest, and how many are nearer than SURE_FACE. */
function nearness(pattern: Pattern, own: Pattern[]): { nearest: number; near: number } {
  let near = 0;
  let nearest = Infinity;
  for (const other of own) {
    const d = distance(pattern, other);
    if (d <= SURE_FACE) near += 1;
    if (d < nearest) nearest = d;
  }
  return { nearest, near };
}

/** Whether a face is sure to be someone's (see SURE_FACE), given its nearness to theirs and the nearest face named for anyone else. */
function sureOf(own: number, { nearest, near }: { nearest: number; near: number }, nearestOther: number): boolean {
  return own >= AUTO_AFTER && near >= votesNeeded(own) && nearestOther > nearest;
}

/**
 * Whether a face the site named by itself for someone is still sure to be theirs, by sureFaces' rule
 * with what is known now: their faces named by hand (`own`) and those of everyone else (`others`).
 * Each pass looks again (lib/face-sweep.ts), so a name that no longer holds is taken back.
 */
export function stillSure(pattern: Pattern, own: Pattern[], others: Pattern[]): boolean {
  return sureOf(own.length, nearness(pattern, own), nearestOf(pattern, others));
}

/**
 * The faces sure enough to be named for someone without asking: near (SURE_FACE) at least
 * votesNeeded of the faces named for them by hand (`own`), and nearer to theirs than to any face named for
 * someone else (`others`). At most one face a photo (the nearest), and none on a photo where a face is
 * theirs already (`theirPhotos`). The nearest first.
 */
export function sureFaces<T extends { memoryId: string; pattern: Pattern }>(own: Pattern[], others: Pattern[], open: T[], theirPhotos: Set<string>): (T & { distance: number })[] {
  if (own.length < AUTO_AFTER) return [];
  const best = new Map<string, T & { distance: number }>();
  for (const face of open) {
    if (theirPhotos.has(face.memoryId)) continue;
    const near = nearness(face.pattern, own);
    if (near.near < votesNeeded(own.length)) continue;
    if (!sureOf(own.length, near, nearestOf(face.pattern, others))) continue;
    const had = best.get(face.memoryId);
    if (!had || near.nearest < had.distance) best.set(face.memoryId, { ...face, distance: near.nearest });
  }
  return [...best.values()].sort((a, b) => a.distance - b.distance);
}

/** Who a face on a photo being added is: `sure` to be filled in, or `ask` to be asked about, or neither. */
export type Recognised = { sure: string | null; ask: string | null; distance: number | null };

/**
 * Who the faces on one photo being added are, from the faces named by hand for each person
 * (`known`, by person): a face is `sure` for the person whose faces it is nearest to when it is
 * sure by sureFaces' rule, and `ask` when it is only near enough to ask about (SAME_FACE, someone
 * with FACES_TO_LEARN named). Unclear faces get neither. A person is on a photo once: when two faces
 * are theirs, only the nearer keeps them.
 */
export function recognise(faces: { pattern: Pattern; score: number | null }[], known: Map<string, Pattern[]>): Recognised[] {
  const out: Recognised[] = faces.map((face) => {
    if (!clearFace(face.score) || face.pattern.length === 0) return { sure: null, ask: null, distance: null };
    const by = [...known.entries()].map(([personId, own]) => ({ personId, own: own.length, ...nearness(face.pattern, own) })).sort((a, b) => a.nearest - b.nearest);
    const [first, second] = by;
    if (!first || first.own < FACES_TO_LEARN || first.nearest > SAME_FACE) return { sure: null, ask: null, distance: null };
    if (sureOf(first.own, first, second?.nearest ?? Infinity)) return { sure: first.personId, ask: null, distance: first.nearest };
    return { sure: null, ask: first.personId, distance: first.nearest };
  });
  // Once a photo: the nearer face keeps the person (and a sure face before one only asked about).
  const rank = (item: Recognised) => (item.sure ? 0 : 1) + (item.distance ?? 2);
  const holder = new Map<string, number>();
  out.forEach((item, index) => {
    const who = item.sure ?? item.ask;
    if (!who) return;
    const had = holder.get(who);
    if (had === undefined || rank(item) < rank(out[had])) holder.set(who, index);
  });
  return out.map((item, index) => {
    const who = item.sure ?? item.ask;
    return who && holder.get(who) !== index ? { sure: null, ask: null, distance: null } : item;
  });
}

/**
 * Two unnamed faces this near (and on different photos) are taken as one person's when faces are
 * grouped. Strict, since a whole group is named in one go (lib/face-sweep.ts).
 */
export const GROUP_FACE = 0.32;
/** A group is asked about once its faces are on this many photos. */
export const GROUP_PHOTOS = 3;

/**
 * Faces that look alike, grouped: two faces on different photos within `within` of each other are in
 * one group, and so is everything linked to them. Groups on fewer than `photos` photos are left out.
 * Each group is named by its first face id, so it keeps its id while it grows. Largest first.
 */
export function groupFaces<T extends { id: string; memoryId: string; pattern: Pattern }>(list: T[], within = GROUP_FACE, photos = GROUP_PHOTOS): { groupId: string; ids: string[]; photos: number }[] {
  const parent = list.map((_, index) => index);
  const root = (i: number): number => {
    while (parent[i] !== i) {
      parent[i] = parent[parent[i]];
      i = parent[i];
    }
    return i;
  };
  for (let i = 0; i < list.length; i++) {
    for (let j = i + 1; j < list.length; j++) {
      if (list[i].memoryId === list[j].memoryId) continue;
      if (distance(list[i].pattern, list[j].pattern) > within) continue;
      const a = root(i);
      const b = root(j);
      if (a !== b) parent[b] = a;
    }
  }
  const byRoot = new Map<number, T[]>();
  list.forEach((face, index) => byRoot.set(root(index), [...(byRoot.get(root(index)) ?? []), face]));
  return [...byRoot.values()]
    .map((faces) => ({ ids: faces.map((face) => face.id).sort(), photos: new Set(faces.map((face) => face.memoryId)).size }))
    .filter((group) => group.photos >= photos)
    .map((group) => ({ groupId: group.ids[0], ids: group.ids, photos: group.photos }))
    .sort((a, b) => b.photos - a.photos || a.groupId.localeCompare(b.groupId));
}

/** A face for someone's picture: turned at most this much (the nose this far off the middle of the eyes, as a part of their distance). */
export const PORTRAIT_TURN = 0.25;
/** …and tilted at most this many degrees (the eyes this far from level). */
export const PORTRAIT_TILT = 12;

/**
 * How good a face is for someone's picture (0 when it isn't usable): looking straight ahead (the nose
 * midway between the eyes), upright and level (the nose under the eyes, the eyes level), large, and
 * surely a face. `points` are the finder's five points (two eyes, the nose, the mouth corners) as
 * parts of the photo's width and height (lib/face-model.ts).
 */
export function portraitQuality(face: { box: FaceBox; points: number[] | null; score: number | null }, width: number, height: number): number {
  const p = face.points;
  if (!p || p.length < 6) return 0;
  const W = Math.max(1, width);
  const H = Math.max(1, height);
  let [ax, ay, bx, by] = [p[0] * W, p[1] * H, p[2] * W, p[3] * H];
  // The eyes from left to right on the photo.
  if (bx < ax) [ax, ay, bx, by] = [bx, by, ax, ay];
  const nx = p[4] * W;
  const ny = p[5] * H;
  const eyes = Math.hypot(bx - ax, by - ay);
  if (eyes < 4) return 0;
  const ux = (bx - ax) / eyes;
  const uy = (by - ay) / eyes;
  const mx = (ax + bx) / 2;
  const my = (ay + by) / 2;
  const turn = Math.abs((nx - mx) * ux + (ny - my) * uy) / eyes;
  const down = ((nx - mx) * -uy + (ny - my) * ux) / eyes;
  const tilt = (Math.abs(Math.atan2(uy, ux)) * 180) / Math.PI;
  if (turn > PORTRAIT_TURN || tilt > PORTRAIT_TILT || down < 0.2) return 0;
  const size = Math.max(face.box.w * W, face.box.h * H);
  const sure = face.score ?? 0.9;
  return sure * (1 - (turn / PORTRAIT_TURN) * 0.6) * (1 - (tilt / PORTRAIT_TILT) * 0.4) * Math.min(1, size / 240);
}

/**
 * The square cut for someone's picture, in pixels of a photo `width` by `height`: around the face with
 * room for the head and a little of the shoulders, kept inside the photo; the middle of the photo when
 * there is no face.
 */
export function portraitSquare(box: FaceBox | null, width: number, height: number, room = 2.1): { left: number; top: number; side: number } {
  const W = Math.max(1, Math.round(width));
  const H = Math.max(1, Math.round(height));
  if (!box) {
    const side = Math.min(W, H);
    return { left: Math.round((W - side) / 2), top: Math.round((H - side) / 2), side };
  }
  const side = Math.round(Math.min(W, H, Math.max(box.w * W, box.h * H) * room));
  const cx = (box.x + box.w / 2) * W;
  // A little lower than the face's middle: the chin and neck rather than the sky above.
  const cy = (box.y + box.h / 2) * H + side * 0.06;
  const left = Math.round(Math.min(Math.max(cx - side / 2, 0), W - side));
  const top = Math.round(Math.min(Math.max(cy - side / 2, 0), H - side));
  return { left, top, side };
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
