import type { Precision } from "@/lib/dates";

/** One memory on the timeline (components/TimeCanvas.tsx), as the server hands it over (lib/time.ts). */
export type TimeItem = {
  id: string;
  /** The memory itself: the same as id, except for the demo's simulated copies. */
  memoryId: string;
  kind: "photo" | "video" | "story";
  title: string | null;
  text: string;
  precision: Precision;
  approx: boolean;
  year: number | null;
  month: number | null;
  day: number | null;
  thumb: string | null;
  full: string | null;
  /** Width over height. */
  ratio: number;
  people: { id: string; name: string }[];
  place: { name: string; maps: string } | null;
  author: { name: string; face: string | null } | null;
  hearts: { id: string; name: string }[];
  comments: number;
  /** A copy made in the demo to try many photos (?sim=1). */
  sim: boolean;
};

/** How close the reader stands: the whole life, the years, the months, the moments. */
export type TimeLevel = 0 | 1 | 2 | 3;
