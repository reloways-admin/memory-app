import type { EventTitle, TimeItem } from "@/lib/time-item";
import { countryCounts, findTrips, homeCountry } from "@/lib/trips";

/**
 * Days that belong together on the timeline: a trip, a wedding, a holiday. Days away from home
 * (photos taken in another country, lib/trips.ts) are one group each, unless a member said that
 * isn't a trip; so is a holiday a member kept by name (lib/holidays.ts), whatever its size. The
 * other days are grouped by the dates alone, so photos that several people added
 * from the same days fall into one group: at least MIN memories with a day each, never more than
 * GAP days apart, lasting at most SPAN days; a day someone named starts a group of its own. A group's name is kept under its first day
 * (event_titles), suggested by the AI or written by a member; until then it is called by its
 * place (a trip: or its country), or by its dates.
 */
export type TimeEvent = {
  /** The first day, "YYYY-MM-DD": the key its name is kept under. */
  key: string;
  from: string;
  to: string;
  ids: string[];
  /** The place most of its memories share, if any. */
  place: string | null;
  /** Who added its memories, the most first. */
  authors: { id: string; name: string; face: string | null }[];
  /** A trip away from home: its countries, the most first. Empty for other groups. */
  countries: string[];
};

const MIN = 6;
const GAP = 1;
const SPAN = 21;

export function dayKey(item: Pick<TimeItem, "precision" | "year" | "month" | "day">): string | null {
  if (item.precision !== "day" || item.year === null || item.month === null || item.day === null) return null;
  return `${String(item.year).padStart(4, "0")}-${String(item.month).padStart(2, "0")}-${String(item.day).padStart(2, "0")}`;
}

function dayNumber(key: string): number {
  return Date.UTC(Number(key.slice(0, 4)), Number(key.slice(5, 7)) - 1, Number(key.slice(8, 10))) / 86_400_000;
}

export function findEvents(items: TimeItem[], titles: Record<string, EventTitle> = {}): TimeEvent[] {
  const dated = items
    .map((item) => ({ item, key: dayKey(item) }))
    .filter((entry): entry is { item: TimeItem; key: string } => entry.key !== null)
    .sort((a, b) => a.key.localeCompare(b.key) || (a.item.takenAt ?? "").localeCompare(b.item.takenAt ?? "") || a.item.id.localeCompare(b.item.id));

  const events: TimeEvent[] = [];
  // Trips away first: each is one group, whatever its size.
  const notTrips = Object.entries(titles)
    .filter(([, title]) => title.kind === "not_trip")
    .map(([day]) => day);
  const home = homeCountry(countryCounts(items.map((item) => ({ country: item.country ?? null }))));
  const trips = findTrips(
    dated.map(({ item, key }) => ({ id: item.id, day: key, country: item.country ?? null })),
    home,
  ).filter((trip) => !notTrips.some((day) => day >= trip.from && day <= trip.to));
  const away = (key: string) => trips.some((trip) => key >= trip.from && key <= trip.to);
  for (const trip of trips) {
    events.push(describe(dated.filter(({ key }) => key >= trip.from && key <= trip.to), trip.countries));
  }
  // Holidays kept by name: from the day their name is kept under to their last day.
  const holidays = Object.entries(titles)
    .filter(([, title]) => title.kind === "holiday" && title.until && title.title)
    .map(([day, title]) => ({ from: day, to: title.until! }));
  const held = (key: string) => holidays.some((holiday) => key >= holiday.from && key <= holiday.to);
  for (const holiday of holidays) {
    const days = dated.filter(({ key }) => key >= holiday.from && key <= holiday.to && !away(key));
    if (days.length) events.push(describe(days));
  }

  // A day someone named (a name, not a trip or a holiday) starts a group of its own, however few
  // its photos, so each name shows: up to its last day when it has one, else on by the dates.
  const named = new Map(
    Object.entries(titles)
      .filter(([, title]) => title.source === "member" && !!title.title && !title.kind)
      .map(([day, title]) => [day, title.until && title.until > day ? title.until : null] as const),
  );
  let run: { item: TimeItem; key: string }[] = [];
  let runName: { day: string; until: string | null } | null = null;
  const close = () => {
    if (run.length >= MIN || (runName && run.length > 0)) events.push(describe(run));
    run = [];
    runName = null;
  };
  for (const entry of dated) {
    if (away(entry.key) || held(entry.key)) {
      close();
      continue;
    }
    const last = run[run.length - 1];
    const newName = named.has(entry.key) && runName?.day !== entry.key;
    const pastName = !!runName?.until && entry.key > runName.until;
    if (last && (newName || pastName || dayNumber(entry.key) - dayNumber(last.key) > GAP || dayNumber(entry.key) - dayNumber(run[0].key) > SPAN)) close();
    if (run.length === 0 && named.has(entry.key)) runName = { day: entry.key, until: named.get(entry.key) ?? null };
    run.push(entry);
  }
  close();
  return events.sort((a, b) => a.from.localeCompare(b.from));
}

function describe(run: { item: TimeItem; key: string }[], countries: string[] = []): TimeEvent {
  const places = new Map<string, number>();
  const authors = new Map<string, { id: string; name: string; face: string | null; n: number }>();
  for (const { item } of run) {
    if (item.place) places.set(item.place.name, (places.get(item.place.name) ?? 0) + 1);
    if (item.author) {
      const known = authors.get(item.author.id);
      authors.set(item.author.id, { ...item.author, n: (known?.n ?? 0) + 1 });
    }
  }
  const [topPlace, topCount] = [...places.entries()].sort((a, b) => b[1] - a[1])[0] ?? [null, 0];
  return {
    key: run[0].key,
    from: run[0].key,
    to: run[run.length - 1].key,
    ids: run.map(({ item }) => item.id),
    place: topPlace && topCount * 2 >= run.length ? topPlace : null,
    authors: [...authors.values()].sort((a, b) => b.n - a.n).map(({ id, name, face }) => ({ id, name, face })),
    countries,
  };
}

/** The name kept for a group: any name whose day falls inside it (the group may have grown since). */
export function keptTitle(event: Pick<TimeEvent, "from" | "to">, titles: Record<string, EventTitle>): { day: string; title: EventTitle } | null {
  // A name someone chose wins over one the AI gave, and that over an empty "the AI found none".
  const rank = (title: EventTitle) => (title.source === "member" ? 2 : title.title ? 1 : 0);
  let found: { day: string; title: EventTitle } | null = null;
  for (const [day, title] of Object.entries(titles)) {
    if (title.kind === "not_trip") continue;
    if (day < event.from || day > event.to) continue;
    if (!found || rank(title) > rank(found.title)) found = { day, title };
  }
  return found;
}
