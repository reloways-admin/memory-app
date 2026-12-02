import type { Precision } from "@/lib/dates";
import type { ThreadItem } from "@/lib/thread";

/** One memory on the timeline (components/TimeCanvas.tsx), as the server hands it over (lib/time.ts). */
export type TimeItem = {
  id: string;
  /** The memory itself: the same as id, except for the demo's simulated copies. */
  memoryId: string;
  kind: "photo" | "video" | "story" | "audio" | "chat";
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
  /** A copy made in the demo to try many photos (?sim=1). */
  sim: boolean;
};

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
