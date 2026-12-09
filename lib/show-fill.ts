/**
 * The photos the AI may choose from when it fills a slideshow to a length (app/actions.ts:
 * fillShow): spread over the years, one from each year before a second from any; within a year,
 * spread over its days, the photos with people and words first. So the AI sees a whole life, not
 * the hundred photos of one summer.
 */
export type Spreadable = { id: string; year: number | null; day: string | null; score: number };

/** Each day's photos best first, one from each day in turn (days in the order of their best photo). */
function overDays<T extends Spreadable>(items: T[]): T[] {
  const days = new Map<string, T[]>();
  for (const item of [...items].sort((a, b) => b.score - a.score)) {
    const key = item.day ?? item.id;
    const list = days.get(key);
    if (list) list.push(item);
    else days.set(key, [item]);
  }
  const lists = [...days.values()];
  const out: T[] = [];
  for (let round = 0; out.length < items.length; round++) {
    for (const list of lists) if (round < list.length) out.push(list[round]);
  }
  return out;
}

/** At most `max` of them, taken one from each year in turn (years in order, the unknown year last). */
export function spreadOverYears<T extends Spreadable>(items: T[], max: number): T[] {
  const years = new Map<number | null, T[]>();
  for (const item of items) {
    const list = years.get(item.year);
    if (list) list.push(item);
    else years.set(item.year, [item]);
  }
  const keys = [...years.keys()].sort((a, b) => (a === null ? 1 : b === null ? -1 : a - b));
  const queues = keys.map((key) => overDays(years.get(key)!));
  const out: T[] = [];
  for (let round = 0; out.length < max; round++) {
    let took = false;
    for (const queue of queues) {
      if (round >= queue.length) continue;
      out.push(queue[round]);
      took = true;
      if (out.length >= max) break;
    }
    if (!took) break;
  }
  return out;
}

/** How much a photo tells, to choose among the photos of one day: people in it, words with it, a note of what is seen. */
export function photoScore(card: { people: unknown[]; title: string | null; text: string; aiNote: string | null }): number {
  return Math.min(card.people.length, 3) * 2 + (card.title || card.text.trim() ? 1 : 0) + (card.aiNote ? 1 : 0);
}
