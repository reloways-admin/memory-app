import type { Precision } from "@/lib/dates";
import type { ThreadItem } from "@/lib/thread";

/** One memory on the timeline (components/TimeCanvas.tsx), as the server hands it over (lib/time.ts). */
export type TimeItem = {
  id: string;
  /** The memory itself: the same as id, except for the demo's simulated copies. */
  memoryId: string;
  /** "note": words someone wrote to them on the wall (lib/wall.ts), on the day they were written; it opens on its own page (app/notes/[id]). */
  kind: "photo" | "video" | "story" | "audio" | "chat" | "note";
  title: string | null;
  text: string;
  precision: Precision;
  approx: boolean;
  year: number | null;
  month: number | null;
  day: number | null;
  /** The camera's clock (ISO), to order a day's photos as they were taken. */
  takenAt: string | null;
  thumb: string | null;
  full: string | null;
  /** A Live Photo's moving seconds (components/LivePhoto.tsx), or null. */
  clip: string | null;
  /** A video kept here, played over the timeline; null for a linked one (YouTube…). */
  video: string | null;
  /** A recording kept here (components/AudioPlayer.tsx), its waveform and length; whether it is their own voice. */
  audio: string | null;
  peaks: number[] | null;
  duration: number | null;
  ownVoice: boolean;
  /** A voice message from a chat: the app, the chat's name and who sent it. */
  chat: { app: string; name: string | null; speaker: string | null } | null;
  /** What is said in a recording, written down. */
  transcript: string | null;
  /** The same in the reader's language, when a translation is kept and it differs; the original stays a tap away. */
  transcriptTr: string | null;
  /** A moment from a chat, its file paths already turned into addresses (lib/thread.ts). */
  thread: ThreadItem[] | null;
  /** How many messages the chat has, when the timeline was sent only its first ones (packTimeline). */
  threadTotal?: number;
  /** Width over height. */
  ratio: number;
  people: { id: string; name: string }[];
  /** The album place (or the exact spot's town), its link to Google Maps, and the exact spot's words. */
  place: { name: string; maps: string; exact: string | null } | null;
  /** The country of its exact place ("DE", "IT"), to find trips away from home (lib/trips.ts). */
  country?: string | null;
  author: { id: string; name: string; face: string | null } | null;
  /** When it was written or added (ISO): under a story or a note, beside who wrote it. */
  createdAt?: string;
  hearts: { id: string; name: string }[];
  comments: number;
  /** Whether anyone left a heart: a small heart on its card (the names are on its sheet). */
  hearted?: boolean;
  /** Up to three of those who left a heart or a comment for everyone, newest first: their faces on its card. */
  responders?: Responder[];
  /** A copy made in the demo to try many photos (?sim=1). */
  sim: boolean;
  /** A note's place on the wall ("See it on the wall" beside it, components/SidePeek.tsx); its colour there (lib/wall.ts: noteTone). */
  href?: string;
  tone?: number;
};

export type Responder = { name: string; face: string | null };

/**
 * Who answered a memory, for its small card: those who left a heart or a comment (never a personal
 * one: the card is the same for every reader), each once, the newest first, at most three.
 */
export function pickResponders(answers: { id: string; name: string; face: string | null; at: Date }[], most = 3): Responder[] {
  const seen = new Set<string>();
  const out: Responder[] = [];
  for (const answer of [...answers].sort((a, b) => b.at.getTime() - a.at.getTime())) {
    if (seen.has(answer.id)) continue;
    seen.add(answer.id);
    out.push({ name: answer.name, face: answer.face });
    if (out.length === most) break;
  }
  return out;
}

/**
 * A memory as the timeline is sent it (app/page.tsx → components/TimeCanvas.tsx): only what its
 * small picture shows, and a Live Photo's address (its seconds play on hover: components/HoverLive.tsx).
 * Left out: what only its own page shows (the full photo, a kept video, the words of a recording, the hearts, the map link and exact place, a
 * chat past its first messages), and every empty value. Thousands of memories in full made a page
 * of several megabytes, slow to open on a phone.
 *
 * What repeats is sent once (PackedTimeline): who added it (`a`) and who is in it (`p`) are places
 * in the timeline's lists of people, a small picture at its usual address is `thumb: 1`, a camera
 * time drops its zero milliseconds, a precision of "none" is left out. Together they were about half
 * of the home page's timeline (5,734 memories: 2.5 MB).
 */
export type PackedTimeItem = Omit<Partial<TimeItem>, "place" | "author" | "people" | "thumb" | "precision"> &
  Pick<TimeItem, "id" | "kind"> & {
    place?: { name: string };
    /** Who added it: its place in PackedTimeline.who. */
    a?: number;
    /** Who is in it: their places in PackedTimeline.people. */
    p?: number[];
    /** Its small picture: 1 when it is at the usual address (/media/m/<id>/thumb.jpg). */
    thumb?: string | 1;
    precision?: Exclude<Precision, "none">;
  };

/** The timeline as it is sent: the memories, and the people they name, each once. */
export type PackedTimeline = {
  items: PackedTimeItem[];
  who: { id: string; name: string; face: string | null }[];
  people: { id: string; name: string }[];
};

/** A chat moment's first messages, as the timeline shows them (components/ChatThread.tsx, limit 6). */
export const THREAD_SHOWN = 6;

const usualThumb = (id: string) => `/media/m/${id}/thumb.jpg`;

export function packTimeline(items: TimeItem[]): PackedTimeline {
  const who: PackedTimeline["who"] = [];
  const people: PackedTimeline["people"] = [];
  const whoAt = new Map<string, number>();
  const personAt = new Map<string, number>();
  const placeOf = <T extends { id: string }>(list: T[], at: Map<string, number>, key: string, value: T) => {
    let index = at.get(key);
    if (index === undefined) {
      index = list.length;
      list.push(value);
      at.set(key, index);
    }
    return index;
  };
  const packed = items.map((item) => {
    const light: Record<string, unknown> = {
      ...item,
      memoryId: item.memoryId === item.id ? undefined : item.memoryId,
      full: undefined,
      video: undefined,
      transcript: undefined,
      transcriptTr: undefined,
      hearts: undefined,
      author: undefined,
      people: undefined,
      a: item.author ? placeOf(who, whoAt, `${item.author.id}\u0000${item.author.name}\u0000${item.author.face ?? ""}`, item.author) : undefined,
      p: item.people.length ? item.people.map((person) => placeOf(people, personAt, `${person.id}\u0000${person.name}`, person)) : undefined,
      thumb: item.thumb === usualThumb(item.id) ? 1 : item.thumb,
      precision: item.precision === "none" ? undefined : item.precision,
      takenAt: item.takenAt?.endsWith(".000Z") ? item.takenAt.slice(0, -5) : item.takenAt,
      ratio: Math.round(item.ratio * 10_000) / 10_000,
      place: item.place ? { name: item.place.name } : null,
      thread: item.thread ? item.thread.slice(0, THREAD_SHOWN) : null,
      threadTotal: item.thread && item.thread.length > THREAD_SHOWN ? item.thread.length : undefined,
    };
    const out: Record<string, unknown> = {};
    for (const [key, value] of Object.entries(light)) {
      const empty = value === null || value === undefined || value === false || value === "" || (Array.isArray(value) && value.length === 0) || (key === "comments" && value === 0);
      if (!empty) out[key] = value;
    }
    return out as PackedTimeItem;
  });
  return { items: packed, who, people };
}

/** The timeline's memories again in full shape, the left-out values empty (the demo's sheet shows the small picture). */
export function unpackTimeline({ items, who, people }: PackedTimeline): TimeItem[] {
  return items.map(({ a, p, thumb, precision, takenAt, place, ...item }) => {
    const small = thumb === 1 ? usualThumb(item.id) : (thumb ?? null);
    return {
      memoryId: item.id,
      title: null,
      text: "",
      approx: false,
      year: null,
      month: null,
      day: null,
      clip: null,
      video: null,
      audio: null,
      peaks: null,
      duration: null,
      ownVoice: false,
      chat: null,
      transcript: null,
      transcriptTr: null,
      thread: null,
      ratio: 1,
      hearts: [],
      comments: 0,
      sim: false,
      ...item,
      precision: precision ?? "none",
      // A camera time sent without its zero milliseconds (packTimeline) is the same moment again.
      takenAt: takenAt ? (takenAt.length === 19 ? `${takenAt}.000Z` : takenAt) : null,
      thumb: small,
      full: item.full ?? small,
      author: a !== undefined ? (who[a] ?? null) : null,
      people: (p ?? []).flatMap((index) => people[index] ?? []),
      place: place ? { name: place.name, maps: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place.name)}`, exact: null } : null,
    };
  });
}

/** Earlier first: by year, month, day, the camera's time, then id (the timeline's own order). */
export function byTime(a: Pick<TimeItem, "year" | "month" | "day" | "takenAt" | "id">, b: Pick<TimeItem, "year" | "month" | "day" | "takenAt" | "id">): number {
  return (
    (a.year ?? 1e9) - (b.year ?? 1e9) ||
    (a.month ?? 0) - (b.month ?? 0) ||
    (a.day ?? 0) - (b.day ?? 0) ||
    (a.takenAt ?? "").localeCompare(b.takenAt ?? "") ||
    a.id.localeCompare(b.id)
  );
}

/** About how many memories come with the page itself; the rest follow right after it (splitTimeline). */
export const FIRST_PART = 160;

/**
 * The timeline in two parts (app/page.tsx, components/CalmHome.tsx): the earliest memories, whole
 * years of them, about `most`, come with the page and are drawn at once; the rest follows right
 * after, in the same answer, without holding the page back (components/TimeCanvas.tsx `later`).
 */
export function splitTimeline(items: TimeItem[], most = FIRST_PART): { first: TimeItem[]; rest: TimeItem[] } {
  const sorted = [...items].sort(byTime);
  if (sorted.length <= most) return { first: sorted, rest: [] };
  const year = sorted[most - 1].year;
  let cut = most;
  // A year is never split: its count and its months stay right while the rest is on its way.
  while (cut < sorted.length && sorted[cut].year === year) cut++;
  return { first: sorted.slice(0, cut), rest: sorted.slice(cut) };
}

/** How close the reader stands: the whole life, the years, the months, the moments. */
export type TimeLevel = 0 | 1 | 2 | 3;

/** A kept name for days that belong together (lib/events.ts), by the group's first day. */
export type EventTitle = {
  title: string;
  names: Partial<Record<"he" | "de" | "en", string>>;
  /** "trip": kept as one trip away; "not_trip": not a trip (those days are grouped by date only). */
  kind?: string | null;
  /** "ai" when the AI suggested it, "member" when someone wrote or confirmed it. */
  source?: string | null;
  /** A holiday kept by name (kind "holiday", lib/holidays.ts): its last day. */
  until?: string | null;
};

/**
 * Whether words are longer than `lines` lines on a card (about `perLine` letters to a line): only
 * then do their last lines fade into the paper (.fade-end), so short words never fade.
 */
export function longerThan(text: string, lines: number, perLine = 46): boolean {
  let count = 0;
  for (const line of text.split("\n")) count += Math.max(1, Math.ceil(line.length / perLine));
  return count > lines;
}
