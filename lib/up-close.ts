/**
 * "Up close": a memory seen from the closest distance of the timeline (app/m/[id], components/UpClose.tsx).
 * These small pieces decide what stands around it: the film strip, where it is in its day, the years of the ruler.
 */

/** The part of a list shown around one place in it: up to `span` on each side, more on one side at an end. */
export function windowAround(length: number, at: number, span: number): { start: number; end: number } {
  if (length <= 0 || at < 0 || at >= length) return { start: 0, end: 0 };
  const size = Math.min(length, span * 2 + 1);
  let start = Math.max(0, at - span);
  start = Math.min(start, length - size);
  return { start, end: start + size };
}

type Dated = { year: number | null; month: number | null; day: number | null; precision: string };

/** Where a memory stands in its day ("12 of 58"), when that day has more than one. */
export function placeInDay(rows: Dated[], at: number): { n: number; of: number } | null {
  const here = rows[at];
  if (!here || here.precision !== "day" || here.year === null) return null;
  const same = (row: Dated) => row.precision === "day" && row.year === here.year && row.month === here.month && row.day === here.day;
  let first = at;
  while (first > 0 && same(rows[first - 1])) first--;
  let last = at;
  while (last < rows.length - 1 && same(rows[last + 1])) last++;
  const of = last - first + 1;
  return of > 1 ? { n: at - first + 1, of } : null;
}

/** The decades marked on the ruler between two years. */
export function decadesBetween(from: number, to: number): number[] {
  const out: number[] = [];
  for (let d = Math.ceil(from / 10) * 10; d <= to; d += 10) out.push(d);
  return out;
}

/** Where a year sits on the ruler, from 0 (the first year) to 1 (the last). */
export function shareOf(year: number, from: number, to: number): number {
  if (to <= from) return 0;
  return Math.min(1, Math.max(0, (year - from) / (to - from)));
}
