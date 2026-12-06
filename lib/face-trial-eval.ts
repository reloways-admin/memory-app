import { iou } from "./face-model";

/**
 * How well each face model tells people apart, measured on the faces already named by hand
 * (lib/face-trial.ts). Each named face is paired with the second model's face at the same spot on
 * the same photo; then, for both models on the same faces: is the nearest face on another photo
 * the same person, and how many faces could be named without asking while almost never wrong.
 */

type Box = { x: number; y: number; w: number; h: number };

export type NamedFace = { memoryId: string; personId: string; box: Box; pattern: number[]; score: number | null };
export type TrialFaceRow = { memoryId: string; box: Box; score: number; pattern: Float32Array };

/** A named face and the second model's face at the same spot. */
export type Pair = { named: NamedFace; trial: TrialFaceRow };

/** The overlap two boxes for the same face need (the two models draw their boxes a little differently). */
export const SAME_SPOT = 0.3;

/** Each named face with the second model's face that overlaps it most, each trial face used once. */
export function pairUp(named: NamedFace[], trials: TrialFaceRow[]): Pair[] {
  const byPhoto = new Map<string, TrialFaceRow[]>();
  for (const face of trials) byPhoto.set(face.memoryId, [...(byPhoto.get(face.memoryId) ?? []), face]);
  const options: { named: NamedFace; trial: TrialFaceRow; overlap: number }[] = [];
  for (const face of named) {
    for (const trial of byPhoto.get(face.memoryId) ?? []) {
      const overlap = iou(face.box, trial.box);
      if (overlap >= SAME_SPOT) options.push({ named: face, trial, overlap });
    }
  }
  options.sort((a, b) => b.overlap - a.overlap);
  const usedNamed = new Set<NamedFace>();
  const usedTrial = new Set<TrialFaceRow>();
  const pairs: Pair[] = [];
  for (const option of options) {
    if (usedNamed.has(option.named) || usedTrial.has(option.trial)) continue;
    usedNamed.add(option.named);
    usedTrial.add(option.trial);
    pairs.push({ named: option.named, trial: option.trial });
  }
  return pairs;
}

/** Straight-line distance (the first model's patterns). */
export function euclid(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = a[i] - b[i];
    sum += d * d;
  }
  return Math.sqrt(sum);
}

/** One minus the cosine (the second model's patterns, made to length 1): 0 the same, 2 opposite. */
export function angle(a: ArrayLike<number>, b: ArrayLike<number>): number {
  let dot = 0;
  for (let i = 0; i < a.length; i++) dot += a[i] * b[i];
  return 1 - dot;
}

type Item = { personId: string; memoryId: string; pattern: ArrayLike<number> };

/** For each face whose person is on another photo too: the nearest face on another photo, and whether it is theirs. */
export function nearestOthers(items: Item[], distance: (a: ArrayLike<number>, b: ArrayLike<number>) => number): { index: number; distance: number; right: boolean }[] {
  const photosOf = new Map<string, Set<string>>();
  for (const item of items) photosOf.set(item.personId, (photosOf.get(item.personId) ?? new Set()).add(item.memoryId));
  const out: { index: number; distance: number; right: boolean }[] = [];
  for (let i = 0; i < items.length; i++) {
    const own = items[i];
    if ((photosOf.get(own.personId)?.size ?? 0) < 2) continue;
    let best = Infinity;
    let who = "";
    for (let j = 0; j < items.length; j++) {
      if (j === i || items[j].memoryId === own.memoryId) continue;
      const d = distance(own.pattern, items[j].pattern);
      if (d < best) {
        best = d;
        who = items[j].personId;
      }
    }
    if (who) out.push({ index: i, distance: best, right: who === own.personId });
  }
  return out;
}

export type Score = {
  /** Faces asked about (their person is on at least two photos). */
  asked: number;
  /** Share whose nearest face on another photo is the same person. */
  right: number;
  /** The most faces that could be named without asking, as a share, while at least 99% (or 98%) of those are right; and the distance it stops at. */
  sure99: { share: number; within: number };
  sure98: { share: number; within: number };
};

/** How far one can go naming the nearest without asking, staying right at least `precision` of the time. */
export function sureShare(nearest: { distance: number; right: boolean }[], precision: number): { share: number; within: number } {
  const sorted = [...nearest].sort((a, b) => a.distance - b.distance);
  let right = 0;
  let best = { share: 0, within: 0 };
  sorted.forEach((item, index) => {
    if (item.right) right += 1;
    const next = sorted[index + 1];
    // Only at the end of equal distances: a cut can't fall between two faces at the same distance.
    if (next && next.distance === item.distance) return;
    if (right / (index + 1) >= precision && right / sorted.length > best.share) best = { share: right / sorted.length, within: item.distance };
  });
  return best;
}

export function score(nearest: { distance: number; right: boolean }[]): Score {
  const asked = nearest.length;
  return {
    asked,
    right: asked ? nearest.filter((item) => item.right).length / asked : 0,
    sure99: sureShare(nearest, 0.99),
    sure98: sureShare(nearest, 0.98),
  };
}

export type Comparison = {
  named: number;
  paired: number;
  old: Score;
  trial: Score;
  /** Faces only one of the two got right (nearest face on another photo). */
  onlyTrial: number;
  onlyOld: number;
  /** The same for small faces (less than a twentieth of the photo's width), which are the hard ones. */
  small: { asked: number; oldRight: number; trialRight: number };
  people: { personId: string; faces: number; oldRight: number; trialRight: number }[];
};

/** Both models on the same named faces. */
export function compare(named: NamedFace[], trials: TrialFaceRow[]): Comparison {
  const pairs = pairUp(named, trials);
  const oldItems = pairs.map((pair) => ({ personId: pair.named.personId, memoryId: pair.named.memoryId, pattern: pair.named.pattern }));
  const trialItems = pairs.map((pair) => ({ personId: pair.named.personId, memoryId: pair.named.memoryId, pattern: pair.trial.pattern }));
  const oldNearest = nearestOthers(oldItems, euclid);
  const trialNearest = nearestOthers(trialItems, angle);
  const trialByIndex = new Map(trialNearest.map((item) => [item.index, item]));
  let onlyTrial = 0;
  let onlyOld = 0;
  const small = { asked: 0, oldRight: 0, trialRight: 0 };
  const people = new Map<string, { faces: number; oldRight: number; trialRight: number }>();
  for (const item of oldNearest) {
    const other = trialByIndex.get(item.index);
    if (!other) continue;
    if (other.right && !item.right) onlyTrial += 1;
    if (item.right && !other.right) onlyOld += 1;
    const pair = pairs[item.index];
    if (pair.named.box.w < 0.05) {
      small.asked += 1;
      if (item.right) small.oldRight += 1;
      if (other.right) small.trialRight += 1;
    }
    const person = people.get(pair.named.personId) ?? { faces: 0, oldRight: 0, trialRight: 0 };
    person.faces += 1;
    if (item.right) person.oldRight += 1;
    if (other.right) person.trialRight += 1;
    people.set(pair.named.personId, person);
  }
  return {
    named: named.length,
    paired: pairs.length,
    old: score(oldNearest),
    trial: score(trialNearest),
    onlyTrial,
    onlyOld,
    small,
    people: [...people.entries()].map(([personId, value]) => ({ personId, ...value })).sort((a, b) => b.faces - a.faces),
  };
}
