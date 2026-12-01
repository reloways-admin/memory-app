/**
 * Trips away from home: days with photos taken in another country than home, close together with
 * no day at home between, become one trip (lib/events.ts shows each as one group on the timeline;
 * "To review" suggests it with a name). Found from each photo's day and the country of its exact
 * place (lib/geo-shape.ts). Photos without a country on those days belong to the trip too (a
 * screenshot, a photo sent by someone). Home is the country with the most photos.
 * No database and no network here (tested).
 */

export type TripInput = { id: string; day: string | null; country: string | null };
export type Trip = { from: string; to: string; ids: string[]; countries: string[] };

/** Days without photos that may lie between two days of one trip. */
export const TRIP_GAP = 3;
/** A trip has at least this many photos. */
export const TRIP_MIN = 3;

function dayNumber(day: string): number {
  return Date.UTC(Number(day.slice(0, 4)), Number(day.slice(5, 7)) - 1, Number(day.slice(8, 10))) / 86_400_000;
}

/** The country most photos were taken in, or null without any. */
export function homeCountry(counts: Iterable<[string, number]>): string | null {
  let best: string | null = null;
  let most = 0;
  for (const [country, n] of counts) {
    if (n > most || (n === most && best !== null && country < best)) {
      best = country;
      most = n;
    }
  }
  return best;
}

/** How many photos each country has. */
export function countryCounts(items: Pick<TripInput, "country">[]): Map<string, number> {
  const counts = new Map<string, number>();
  for (const item of items) if (item.country) counts.set(item.country, (counts.get(item.country) ?? 0) + 1);
  return counts;
}

export function findTrips(items: TripInput[], home: string | null): Trip[] {
  if (!home) return [];
  const days = new Map<string, { abroad: Set<string>; home: boolean; ids: string[] }>();
  for (const item of items) {
    if (!item.day || !/^\d{4}-\d{2}-\d{2}$/.test(item.day)) continue;
    const day = days.get(item.day) ?? { abroad: new Set<string>(), home: false, ids: [] };
    day.ids.push(item.id);
    if (item.country && item.country !== home) day.abroad.add(item.country);
    else if (item.country === home) day.home = true;
    days.set(item.day, day);
  }
  // A day with a photo abroad is a day away (the day of travel too); a day with photos only at
  // home is at home, and ends a trip.
  const sorted = [...days.keys()].sort();
  const trips: Trip[] = [];
  let run: string[] = [];
  const close = () => {
    if (run.length) {
      const from = run[0];
      const to = run[run.length - 1];
      const inside = sorted.filter((day) => day >= from && day <= to);
      const ids = inside.flatMap((day) => days.get(day)!.ids).sort();
      const countries = new Map<string, number>();
      for (const day of inside) for (const country of days.get(day)!.abroad) countries.set(country, (countries.get(country) ?? 0) + 1);
      if (ids.length >= TRIP_MIN) {
        trips.push({ from, to, ids, countries: [...countries.entries()].sort((a, b) => b[1] - a[1] || a[0].localeCompare(b[0])).map(([country]) => country) });
      }
    }
    run = [];
  };
  let homeSince: string | null = null;
  for (const day of sorted) {
    const info = days.get(day)!;
    if (info.abroad.size > 0) {
      const last = run[run.length - 1];
      if (last && (homeSince !== null || dayNumber(day) - dayNumber(last) > TRIP_GAP + 1)) close();
      run.push(day);
      homeSince = null;
    } else if (info.home && run.length) {
      homeSince = day;
    }
  }
  close();
  return trips;
}

/** A country's name in a language ("IT" → "Italien", "איטליה", "Italy"), or the code itself. */
export function countryName(code: string, lang: string): string {
  try {
    return new Intl.DisplayNames([lang], { type: "region" }).of(code) ?? code;
  } catch {
    return code;
  }
}
