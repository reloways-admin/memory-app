import type { Precision } from "@/lib/dates";
import type { ThreadItem } from "@/lib/thread";

/** One memory on the timeline (components/TimeCanvas.tsx), as the server hands it over (lib/time.ts). */
export type TimeItem = {
  id: string;
  /** The memory itself: the same as id, except for the demo's simulated copies. */
  memoryId: string;
  /** "note": words someone wrote to them on the wall (lib/wall.ts), on the day they were written; it opens where the wall shows it (`href`). */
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
  hearts: { id: string; name: string }[];
  comments: number;
  /** Whether anyone left a heart: a small heart on its card (the names are on its sheet). */
  hearted?: boolean;
  /** Up to three of those who left a heart or a comment for everyone, newest first: their faces on its card. */
  responders?: Responder[];
  /** A copy made in the demo to try many photos (?sim=1). */
  sim: boolean;
  /** A note's place on the wall, opened instead of a memory's page; its colour there (lib/wall.ts: noteTone). */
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
 */
export type PackedTimeItem = Omit<Partial<TimeItem>, "place"> & Pick<TimeItem, "id" | "kind"> & { place?: { name: string } };

/** A chat moment's first messages, as the timeline shows them (components/ChatThread.tsx, limit 6). */
export const THREAD_SHOWN = 6;

export function packTimeline(items: TimeItem[]): PackedTimeItem[] {
  return items.map((item) => {
    const light: Record<string, unknown> = {
      ...item,
      memoryId: item.memoryId === item.id ? undefined : item.memoryId,
      full: undefined,
      video: undefined,
      transcript: undefined,
      transcriptTr: undefined,
      hearts: undefined,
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
}

/** The timeline's memories again in full shape, the left-out values empty (the demo's sheet shows the small picture). */
export function unpackTimeline(items: PackedTimeItem[]): TimeItem[] {
  return items.map((item) => ({
    memoryId: item.id,
    title: null,
    text: "",
    precision: "none",
    approx: false,
    year: null,
    month: null,
    day: null,
    takenAt: null,
    thumb: null,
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
    people: [],
    author: null,
    hearts: [],
    comments: 0,
    sim: false,
    ...item,
    full: item.full ?? item.thumb ?? null,
    place: item.place ? { name: item.place.name, maps: `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(item.place.name)}`, exact: null } : null,
  }));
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
