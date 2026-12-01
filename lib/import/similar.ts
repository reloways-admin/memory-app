/**
 * Near-identical photos among those waiting (a burst, the same pose taken three times): they are
 * grouped, and the best one is suggested, so the family keeps one and leaves the rest out with a
 * tap. Two photos are near-identical when their fingerprints (lib/import/phash.ts) are close and
 * they were taken within minutes of each other (or, without a time, side by side in the import).
 * The best is the one the AI rated highest (quality 1–5), then the bigger file, then the first.
 * Videos are never grouped: each is its own moment.
 */
import { hashDistance, isMeaningful } from "@/lib/import/phash";

export const SIMILAR_DISTANCE = 12;
const WINDOW_MS = 5 * 60 * 1000;
const LOOK_BACK = 6;

export type SimilarInput = {
  id: string;
  phash: string | null;
  /** The camera's time in milliseconds, or null. */
  time: number | null;
  /** Position in the import, for photos without a time. */
  order: number;
  quality: number | null;
  bytes: number;
  video?: boolean;
};

export type SimilarPlace = { group: string; best: boolean; size: number };

export function similarGroups(items: SimilarInput[]): Map<string, SimilarPlace> {
  const photos = items.filter((item) => !item.video && item.phash && isMeaningful(item.phash));
  const parent = new Map<string, string>(photos.map((item) => [item.id, item.id]));
  const find = (id: string): string => {
    let root = id;
    while (parent.get(root) !== root) root = parent.get(root)!;
    parent.set(id, root);
    return root;
  };
  // Each photo is compared with the few just before it, in two orders that come out the same every
  // time (so the groups never change from one look at the page to the next): those with the
  // camera's time by that time, and all of them by their place in the import, for those without.
  const join = (list: SimilarInput[], close: (a: SimilarInput, b: SimilarInput) => boolean) => {
    for (let i = 0; i < list.length; i++) {
      for (let j = Math.max(0, i - LOOK_BACK); j < i; j++) {
        const a = list[i];
        const b = list[j];
        if (close(a, b) && hashDistance(a.phash!, b.phash!) <= SIMILAR_DISTANCE) parent.set(find(a.id), find(b.id));
      }
    }
  };
  const byPlace = (a: SimilarInput, b: SimilarInput) => a.order - b.order || (a.id < b.id ? -1 : a.id > b.id ? 1 : 0);
  const timed = photos.filter((item) => item.time !== null).sort((a, b) => a.time! - b.time! || byPlace(a, b));
  const all = [...photos].sort(byPlace);
  join(timed, (a, b) => Math.abs(a.time! - b.time!) <= WINDOW_MS);
  join(all, (a, b) => (a.time === null || b.time === null) && Math.abs(a.order - b.order) <= 3);

  const groups = new Map<string, SimilarInput[]>();
  for (const item of all) {
    const root = find(item.id);
    groups.set(root, [...(groups.get(root) ?? []), item]);
  }
  const places = new Map<string, SimilarPlace>();
  for (const members of groups.values()) {
    if (members.length < 2) continue;
    const best = [...members].sort((a, b) => (b.quality ?? 3) - (a.quality ?? 3) || b.bytes - a.bytes || byPlace(a, b))[0];
    for (const item of members) places.set(item.id, { group: best.id, best: item.id === best.id, size: members.length });
  }
  return places;
}
