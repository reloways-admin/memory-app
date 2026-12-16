"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { createContext, useCallback, useContext, useEffect, useLayoutEffect, useMemo, useRef, useState, useTransition } from "react";
import { ANCHOR_KEY, OPENING_KEY } from "@/components/UpClose";
import { SidePeek } from "@/components/SidePeek";
import { dropSpot, isNoteId, markReadAll, pageHref, PEEK_EVENT, PEEK_MEDIA, takeSpot, type PeekAsk } from "@/lib/side-peek";
import { flushSync } from "react-dom";
import { nameEvent } from "@/app/actions";
import { formatDate, formatDayRange, monthName, type Lang, SITE_TIME_ZONE } from "@/lib/dates";
import { findEvents, keptTitle, type TimeEvent } from "@/lib/events";
import { countryName } from "@/lib/trips";
import { MESSAGES, type Messages } from "@/lib/i18n/messages";
import { byTime, longerThan, unpackTimeline, type EventTitle, type PackedTimeline, type TimeItem, type TimeLevel } from "@/lib/time-item";
import { Avatar } from "@/components/Avatar";
import { HeartButton } from "@/components/HeartButton";
import { LivePhoto } from "@/components/LivePhoto";
import { HoverLive } from "@/components/HoverLive";
import { OpenablePhoto } from "@/components/PhotoViewer";
import { downloadName } from "@/lib/download-name";
import { ChevronIcon, CommentIcon, EditIcon, HeartIcon, PlaceIcon, PlayIcon, QuoteIcon, VoiceIcon } from "@/components/Icons";
import { AudioPlayer, Waveform } from "@/components/AudioPlayer";
import { ChatThread } from "@/components/ChatThread";
import { senderFaces, type ChatFaces, type ThreadItem } from "@/lib/thread";

/** The first few words of a chat moment, as small bubbles (inside a tile that opens it: nothing to press). */
function MiniThread({ thread, count }: { thread: ThreadItem[]; count: number }) {
  return (
    <span className="flex min-h-0 flex-col gap-1 overflow-hidden">
      {thread
        .filter((item) => item.text || item.photo || item.audio)
        .slice(0, count)
        .map((item, index) => (
          <span key={index} className={`flex ${item.own ? "justify-start" : "justify-end"}`}>
            <span dir="auto" className={`line-clamp-2 max-w-[88%] rounded-[10px] px-2 py-1 text-[10.5px] leading-snug md:text-[11.5px] ${item.own ? "bg-glow-soft" : "bg-raised"}`}>
              {item.text || (item.photo ? "📷" : "🎙")}
            </span>
          </span>
        ))}
    </span>
  );
}
import { chatLine, formatDuration } from "@/lib/audio";

/** The remembered person's name, for "Ruth's voice" on recordings in their own voice. */
const PersonName = createContext("");
/** What the photos beside chat messages are chosen from (lib/thread.ts senderFaces). */
const Faces = createContext<ChatFaces | null>(null);
/** The photo beside each sender of a chat moment on the timeline. */
function useChatFaces(item: TimeItem): Record<string, string | null> | undefined {
  const faces = useContext(Faces);
  return useMemo(() => (faces && item.thread ? senderFaces(item.thread, faces, item.author ? { face: item.author.face } : null) : undefined), [faces, item.thread, item.author]);
}

function audioLabels(t: Messages) {
  return { play: t.voice.play, pause: t.voice.pause, cantPlay: t.voice.cantPlay, download: t.voice.download, seek: t.voice.seek };
}

/**
 * The timeline: the whole life as one canvas, zoomed like a
 * phone's gallery, instead of going into a year, then a month, then a memory.
 *
 * Four distances: the whole life (each year a strip of small squares), the years, the months, the
 * moments. Two fingers, a trackpad pinch, the bar at the bottom or + / − move between them, and the
 * memory under the fingers stays where it was; the tiles glide to their new places (View
 * Transitions). Tapping a year goes closer to it. The rail at the side is the life itself: drag it
 * to fly through the years. A memory opens over the canvas with everything known about it, and
 * its full page (comments, editing) is one tap further. The open memory sits in the address
 * (#m=<id>), so the phone's back closes it and a link opens it.
 *
 * Up close (months, moments), days that belong together (a trip, a wedding: lib/events.ts) sit in
 * one group with a name, whoever added their photos; in the moments, each photo shows the face of
 * who added it, and the timeline can show only what one person added.
 */
type Row =
  | { kind: "year"; year: number; items: TimeItem[]; months: { month: number | null; items: TimeItem[] }[] }
  | { kind: "gap"; from: number; to: number }
  | { kind: "undated"; items: TimeItem[] };
type Anchor = { key: string; y: number };
type TransitionDoc = Document & { startViewTransition?: (update: () => void | Promise<void>) => { finished: Promise<void> } };

/** How many squares in a row, per distance (phone, then wider screens). */
const GRID: Record<TimeLevel, string> = {
  0: "grid-cols-10 gap-[3px] md:grid-cols-[repeat(20,minmax(0,1fr))] lg:grid-cols-[repeat(26,minmax(0,1fr))]",
  1: "grid-cols-4 gap-1 md:grid-cols-8 md:gap-1.5",
  2: "grid-cols-3 gap-1.5 md:grid-cols-5 md:gap-2",
  3: "grid-cols-1 items-start gap-9 md:grid-cols-2 md:gap-x-6 lg:grid-cols-3",
};
const ROUND: Record<TimeLevel, string> = { 0: "rounded-[4px]", 1: "rounded-[8px]", 2: "rounded-[12px]", 3: "rounded-[var(--radius)]" };
const NONE = new Set<string>();

/**
 * Drawing only what is near the screen (Cells below): thousands of memories drawn at once made the
 * timeline slow on phones, to open, to zoom and to come back to. A grid's memories are drawn a few
 * at a time as they come within two screens; before that each is an empty space of its size
 * (Ghost), so the page keeps its length and nothing moves.
 */
const CHUNK: Record<TimeLevel, number> = { 0: 30, 1: 24, 2: 15, 3: 6 };
/** The first memories in time are drawn straight away, on the server too. */
const FIRST = 36;
/** What must be drawn now, not when it comes near: what a zoom keeps in place, the memory coming back from Up close. */
const Drawn = createContext<{ now: Set<string>; first: Set<string> }>({ now: NONE, first: NONE });
/** Chrome keeps what is on screen in place when something above it grows; Safari doesn't, so Chunk does it there. */
const keepsPlace = () => typeof CSS !== "undefined" && CSS.supports("overflow-anchor", "auto");
/** Read by lib/time.ts, so the page is drawn at the zoom the reader left it. */
const ZOOM_COOKIE = "memory_zoom";

/** A seeded random, so the server and the browser make the same simulation. */
function seeded(seed: number) {
  return () => {
    seed = (seed + 0x6d2b79f5) | 0;
    let t = Math.imul(seed ^ (seed >>> 15), 1 | seed);
    t = (t + Math.imul(t ^ (t >>> 7), 61 | t)) ^ t;
    return ((t ^ (t >>> 14)) >>> 0) / 4294967296;
  };
}

/** The demo only (?sim=1): copies of its photos and notes spread over the life, more in later years, to feel many photos. */
function simulated(items: TimeItem[], born: number | null, died: number | null): TimeItem[] {
  const photos = items.filter((item) => item.kind === "photo");
  const stories = items.filter((item) => item.kind === "story");
  if (photos.length === 0) return items;
  const rand = seeded(7);
  const from = (born ?? 1940) + 4;
  const to = died ?? 2020;
  const out = [...items];
  // A trip: some twenty photos over six days, added by two people, so groups can be seen.
  const authors = [...new Map(items.flatMap((item) => (item.author ? [[item.author.id, item.author] as const] : []))).values()];
  const tripPlace = items.find((item) => item.place)?.place ?? null;
  for (let i = 0; i < 22; i++) {
    const source = photos[Math.floor(rand() * photos.length)];
    const day = 12 + Math.floor((i / 22) * 6);
    out.push({
      ...source,
      id: `simtrip${i}-${source.id}`,
      year: 1992,
      month: 8,
      day,
      precision: "day",
      approx: false,
      takenAt: `1992-08-${String(day).padStart(2, "0")}T${String(9 + (i % 9)).padStart(2, "0")}:00:00.000Z`,
      place: tripPlace,
      author: authors.length ? authors[i % Math.min(2, authors.length)] : source.author,
      sim: true,
    });
  }
  for (let i = 0; i < 520; i++) {
    const year = Math.round(from + Math.pow(rand(), 0.55) * (to - from));
    const source = stories.length > 0 && rand() < 0.12 ? stories[Math.floor(rand() * stories.length)] : photos[Math.floor(rand() * photos.length)];
    const month = rand() < 0.85 ? 1 + Math.floor(rand() * 12) : null;
    const day = month !== null && rand() < 0.6 ? 1 + Math.floor(rand() * 28) : null;
    out.push({
      ...source,
      id: `sim${i}-${source.id}`,
      year,
      month,
      day,
      precision: day !== null ? "day" : month !== null ? "month" : "year",
      approx: false,
      sim: true,
    });
  }
  return out;
}

/** The life as rows: a row per year with memories, one quiet row for each stretch of empty years, the undated last. */
/**
 * The rows of the timeline: a year with its memories, the empty years between them, the undated at
 * the end. While the rest of the timeline is still on its way (`until`: the last year already here),
 * the rows stop there: no years shown empty that aren't, and no undated yet.
 */
function buildRows(items: TimeItem[], born: number | null, died: number | null, until: number | null = null) {
  const byYear = new Map<number, TimeItem[]>();
  const undated: TimeItem[] = [];
  for (const item of items) {
    if (item.year === null) undated.push(item);
    else byYear.set(item.year, [...(byYear.get(item.year) ?? []), item]);
  }
  const years = [...byYear.keys()].sort((a, b) => a - b);
  const ends = [born, died, years[0], years[years.length - 1]].filter((y): y is number => y !== null && y !== undefined);
  const from = ends.length ? Math.min(...ends) : 2000;
  const to = ends.length ? Math.max(...ends) : from;
  const rows: Row[] = [];
  let gap: number | null = null;
  const last = until === null ? to : Math.min(to, until);
  for (let year = from; year <= last; year++) {
    const list = byYear.get(year);
    if (!list) {
      gap ??= year;
      continue;
    }
    if (gap !== null) rows.push({ kind: "gap", from: gap, to: year - 1 });
    gap = null;
    const months = new Map<number | null, TimeItem[]>();
    for (const item of list) months.set(item.month, [...(months.get(item.month) ?? []), item]);
    rows.push({ kind: "year", year, items: list, months: [...months.entries()].map(([month, monthItems]) => ({ month, items: monthItems })) });
  }
  if (until !== null) return { rows, from, to };
  if (gap !== null) rows.push({ kind: "gap", from: gap, to });
  if (undated.length) rows.push({ kind: "undated", items: undated });
  return { rows, from, to };
}

const LOCALES: Record<Lang, string> = { he: "he-IL", de: "de-DE", en: "en-GB" };

function reducedMotion(): boolean {
  return window.matchMedia("(prefers-reduced-motion: reduce)").matches;
}

/**
 * The open memory lives in the address's #m=<id>: the phone's back closes it and a link opens it,
 * and the page itself is not drawn again (RouteTransition starts a new page when the path or the query changes).
 */
function urlWith(id: string | null): string {
  const url = new URL(window.location.href);
  url.hash = id ? `m=${encodeURIComponent(id)}` : "";
  return url.pathname + url.search + url.hash;
}

function idInAddress(): string | null {
  return new URLSearchParams(window.location.hash.slice(1)).get("m");
}

/** What sits under a point (or nearest to it), and where it is now, to keep it there after zooming. */
function anchorAt(x: number, y: number): Anchor | null {
  const hit = document.elementFromPoint(x, y)?.closest<HTMLElement>("[data-anchor]");
  if (hit?.dataset.anchor) return { key: hit.dataset.anchor, y: hit.getBoundingClientRect().top };
  let best: Anchor | null = null;
  let bestDistance = Infinity;
  for (const el of document.querySelectorAll<HTMLElement>("[data-anchor]")) {
    const rect = el.getBoundingClientRect();
    if (rect.bottom < 0 || rect.top > window.innerHeight) continue;
    const distance = Math.abs(rect.top + rect.height / 2 - y);
    if (distance < bestDistance && el.dataset.anchor) {
      bestDistance = distance;
      best = { key: el.dataset.anchor, y: rect.top };
    }
  }
  return best;
}

/** The memories on screen now: only these glide to their new places (the rest fade). */
function visibleIds(): Set<string> {
  const out = new Set<string>();
  for (const el of document.querySelectorAll<HTMLElement>("[data-tid]")) {
    const rect = el.getBoundingClientRect();
    if (rect.top > window.innerHeight + 150) break;
    if (rect.bottom > -150 && el.dataset.tid) out.add(el.dataset.tid);
    if (out.size >= 220) break;
  }
  return out;
}

const vtName = (id: string) => `m-${id.replace(/[^a-zA-Z0-9_-]/g, "")}`;

export function TimeCanvas({
  lang,
  name = "",
  born,
  died,
  items: packed,
  later,
  titles,
  initialLevel,
  viewer,
  demo,
  simulate,
  faces = null,
  menu = true,
}: {
  lang: Lang;
  /** The remembered person's name, in the reader's language. */
  name?: string;
  /** For the photos beside chat messages (lib/chat-faces.ts). */
  faces?: ChatFaces | null;
  born: number | null;
  died: number | null;
  /** Sent light (lib/time-item.ts packTimeline): the first part, the earliest years (splitTimeline). */
  items: PackedTimeline;
  /** The rest of the timeline, coming right after the page in the same answer; drawn when it is here. */
  later?: Promise<PackedTimeline>;
  /** Names kept for days that belong together, by day (lib/events.ts). */
  titles: Record<string, EventTitle>;
  initialLevel: TimeLevel;
  viewer: { id: string; name: string };
  /** The demo place: offers the simulation of many photos. */
  demo: boolean;
  simulate: boolean;
  /**
   * Whether a phone shows the site's menu at the bottom (components/Shell.tsx): the distances and the
   * ruler stand above it. The selection has no menu (lib/calm.ts), so they go down to the screen's edge.
   */
  menu?: boolean;
}) {
  const t = MESSAGES[lang];
  const rtl = lang === "he";
  // The rest of the timeline (`later`) joins the first part once it is here; until then the timeline
  // ends at the last year already here, with a line saying more is coming.
  const [rest, setRest] = useState<PackedTimeline | null>(null);
  useEffect(() => {
    if (!later) return;
    let live = true;
    later.then(
      (part) => live && setRest(part),
      () => live && setRest({ items: [], who: [], people: [] }),
    );
    return () => {
      live = false;
    };
  }, [later]);
  const waiting = !!later && rest === null;
  const real = useMemo(() => (rest ? [...unpackTimeline(packed), ...unpackTimeline(rest)] : unpackTimeline(packed)), [packed, rest]);
  const all = useMemo(() => (simulate ? simulated(real, born, died) : real).slice().sort(byTime), [real, simulate, born, died]);
  // Who added what: everyone, or one person's memories only.
  const [who, setWho] = useState<string | null>(null);
  const contributors = useMemo(() => {
    const count = new Map<string, { id: string; name: string; n: number }>();
    for (const item of all) if (item.author) count.set(item.author.id, { id: item.author.id, name: item.author.name, n: (count.get(item.author.id)?.n ?? 0) + 1 });
    return [...count.values()].sort((a, b) => b.n - a.n);
  }, [all]);
  const items = useMemo(() => (who ? all.filter((item) => item.author?.id === who) : all), [all, who]);
  // While the rest is on its way: the last year of the first part (its whole years are here: splitTimeline).
  const until = useMemo(() => (waiting ? Math.max(...all.flatMap((item) => (item.year === null ? [] : [item.year])), -Infinity) : null), [waiting, all]);
  const { rows, from, to } = useMemo(() => buildRows(items, born, died, until === -Infinity ? null : until), [items, born, died, until]);
  // Days that belong together, and the group each memory is in.
  const eventOf = useMemo(() => {
    const map = new Map<string, TimeEvent>();
    for (const event of findEvents(items, titles)) for (const id of event.ids) map.set(id, event);
    return map;
  }, [items, titles]);
  const ordered = useMemo(() => rows.flatMap((row) => (row.kind === "gap" ? [] : row.items)), [rows]);
  const indexOf = useMemo(() => new Map(ordered.map((item, index) => [item.id, index])), [ordered]);
  // Their age in a year of their life; none after the year they died (a note written to them later, a visit).
  const ageOf = useCallback((year: number | null) => (year !== null && born !== null && year >= born && (died === null || year <= died) ? year - born : null), [born, died]);

  const [level, setLevel] = useState<TimeLevel>(initialLevel);
  const [named, setNamed] = useState<Set<string>>(NONE);
  // What must be drawn now (Drawn): the first memories in time, and what a zoom or the way back keeps in place.
  const [drawnNow, setDrawnNow] = useState<Set<string>>(NONE);
  const firstIds = useMemo(() => new Set(ordered.slice(0, FIRST).map((item) => item.id)), [ordered]);
  const drawn = useMemo(() => ({ now: drawnNow, first: firstIds }), [drawnNow, firstIds]);
  const [open, setOpen] = useState<number | null>(null);
  const [where, setWhere] = useState<{ label: string; year: number; pill: boolean } | null>(null);
  const [active, setActive] = useState(false);
  const [drag, setDrag] = useState<{ year: number; top: number } | null>(null);

  const levelRef = useRef<TimeLevel>(initialLevel);
  const openRef = useRef<number | null>(open);
  const pushed = useRef(false);
  const busy = useRef(false);
  const wrapRef = useRef<HTMLDivElement>(null);
  const canvasRef = useRef<HTMLDivElement>(null);
  const railRef = useRef<HTMLDivElement>(null);

  useEffect(() => {
    openRef.current = open;
  }, [open]);

  const router = useRouter();

  // An older link with #m=<id> opens that memory Up close (a demo copy, which has no page, over the timeline).
  useEffect(() => {
    const frame = requestAnimationFrame(() => {
      const id = idInAddress();
      const index = id ? indexOf.get(id) : undefined;
      if (index === undefined) return;
      if (ordered[index].sim) setOpen(index);
      else router.replace(`/m/${ordered[index].memoryId}`);
    });
    return () => cancelAnimationFrame(frame);
  }, [indexOf, ordered, router]);

  // Back from "Up close" (components/UpClose.tsx): at the distance asked for, the memory in the
  // middle of the screen, its photo shrinking back into its tile. First its group is drawn (Drawn),
  // at that distance; once it is, the effect after this one puts it in the middle, before the
  // screen is painted.
  const returning = useRef<{ id: string; year: number | null; done?: () => void } | null>(null);
  /** Back to a memory in the part of the timeline still on its way (`later`): found once it is here. */
  const backLater = useRef<{ id: string; done?: () => void } | null>(null);
  useLayoutEffect(() => {
    let raw: string | null = null;
    try {
      raw = window.sessionStorage.getItem(ANCHOR_KEY);
      window.sessionStorage.removeItem(ANCHOR_KEY);
    } catch {
      raw = null;
    }
    const done = window.__timelineShown;
    window.__timelineShown = undefined;
    // Back from a note or a story opened outside the timeline on a phone (components/OpenWritten.tsx):
    // to what was tapped there, not to the same one on the timeline.
    const spot = takeSpot();
    if (spot) {
      done?.();
      requestAnimationFrame(() => document.getElementById(spot)?.scrollIntoView({ block: "center" }));
      return;
    }
    const anchor = raw ? (JSON.parse(raw) as { id: string; level?: number; at?: number }) : null;
    if (!anchor || Date.now() - (anchor.at ?? 0) > 30 * 60 * 1000) {
      done?.();
      return;
    }
    const want = Math.min(3, Math.max(0, anchor.level ?? levelRef.current)) as TimeLevel;
    if (want !== levelRef.current) {
      levelRef.current = want;
      setLevel(want);
      document.cookie = `${ZOOM_COOKIE}=${want}; path=/; max-age=31536000; samesite=lax`;
    }
    const item = ordered.find((entry) => entry.id === anchor.id || entry.memoryId === anchor.id);
    // A memory in the part still on its way: found once it is here (the effect after this one).
    if (!item && waiting) {
      backLater.current = { id: anchor.id, done };
      return;
    }
    returning.current = { id: item?.id ?? anchor.id, year: item?.year ?? null, done };
    setDrawnNow(new Set([item?.id ?? anchor.id]));
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  useLayoutEffect(() => {
    const back = backLater.current;
    if (!back || waiting) return;
    backLater.current = null;
    const item = ordered.find((entry) => entry.id === back.id || entry.memoryId === back.id);
    returning.current = { id: item?.id ?? back.id, year: item?.year ?? null, done: back.done };
    setDrawnNow(new Set([item?.id ?? back.id]));
  }, [waiting, ordered]);
  useLayoutEffect(() => {
    const back = returning.current;
    if (!back || !drawnNow.has(back.id)) return;
    returning.current = null;
    const tile = document.querySelector<HTMLElement>(`[data-tid="${CSS.escape(back.id)}"]`);
    const target = tile ?? (back.year !== null ? document.querySelector<HTMLElement>(`[data-anchor="y-${back.year}"]`) : null);
    // In the middle of the screen; again just after, as the router may still set the scroll itself.
    const centre = () => {
      if (!target) return;
      const rect = target.getBoundingClientRect();
      window.scrollBy(0, rect.top - window.innerHeight / 2 + Math.min(rect.height, window.innerHeight * 0.6) / 2);
    };
    centre();
    requestAnimationFrame(centre);
    window.setTimeout(centre, 120);
    const media = tile ? (tile.querySelector<HTMLElement>("[data-media]") ?? tile) : null;
    if (media && back.done) {
      media.style.viewTransitionName = "open-media";
      window.setTimeout(() => (media.style.viewTransitionName = ""), 900);
    }
    back.done?.();
  }, [drawnNow, level]);

  /** Move to another distance, keeping the anchor where it was, the tiles gliding there. */
  const zoomTo = useCallback((next: number, anchor: Anchor | null) => {
    if (busy.current || next < 0 || next > 3 || next === levelRef.current) return;
    const target = next as TimeLevel;
    const keep = anchor ?? anchorAt(window.innerWidth / 2, window.innerHeight / 2);
    // What is on screen now is drawn at once at the new distance (the rest as it comes near).
    const near = visibleIds();
    if (keep?.key.startsWith("t-")) near.add(keep.key.slice(2));
    const apply = () => {
      flushSync(() => {
        setDrawnNow(near);
        setLevel(target);
      });
      levelRef.current = target;
      document.cookie = `${ZOOM_COOKIE}=${target}; path=/; max-age=31536000; samesite=lax`;
      if (!keep) return;
      const el = document.querySelector<HTMLElement>(`[data-anchor="${CSS.escape(keep.key)}"]`);
      if (el) window.scrollBy(0, el.getBoundingClientRect().top - keep.y);
    };
    const doc = document as TransitionDoc;
    if (!doc.startViewTransition || reducedMotion()) {
      apply();
      return;
    }
    busy.current = true;
    flushSync(() => setNamed(new Set(near)));
    doc
      .startViewTransition(apply)
      .finished.catch(() => {})
      .finally(() => {
        busy.current = false;
        setNamed(NONE);
      });
  }, []);

  const zoomYear = useCallback(
    (year: number) => {
      const el = document.querySelector<HTMLElement>(`[data-anchor="y-${year}"]`);
      zoomTo(Math.max(levelRef.current + 1, 1), el ? { key: `y-${year}`, y: Math.min(el.getBoundingClientRect().top, 110) } : null);
    },
    [zoomTo],
  );

  // Pinching: two fingers on a phone, a trackpad (ctrl + wheel in Chrome, gesture events in Safari).
  useEffect(() => {
    const canvas = canvasRef.current;
    const wrap = wrapRef.current;
    if (!canvas || !wrap) return;
    let start = 0;
    let cx = 0;
    let cy = 0;
    let pinching = false;
    let wheel = 0;
    let wheelTimer = 0;
    let lastStep = 0;
    let gestureBase = 1;
    const inside = (target: EventTarget | null) => target instanceof Node && canvas.contains(target);

    const live = (scale: number) => {
      const rect = wrap.getBoundingClientRect();
      wrap.style.transition = "none";
      wrap.style.transformOrigin = `${cx - rect.left}px ${cy - rect.top}px`;
      wrap.style.transform = `scale(${scale})`;
    };
    const settle = (animate: boolean) => {
      wrap.style.transition = animate ? "transform 240ms cubic-bezier(.2,.8,.2,1)" : "none";
      wrap.style.transform = "";
    };
    const step = (dir: 1 | -1, x: number, y: number) => {
      const now = performance.now();
      if (busy.current || now - lastStep < 420) return false;
      lastStep = now;
      settle(false);
      zoomTo(levelRef.current + dir, anchorAt(x, y));
      return true;
    };
    const distance = (e: TouchEvent) =>
      Math.hypot(e.touches[0].clientX - e.touches[1].clientX, e.touches[0].clientY - e.touches[1].clientY);

    const onTouchStart = (e: TouchEvent) => {
      if (e.touches.length !== 2 || openRef.current !== null) return;
      pinching = true;
      start = distance(e);
      cx = (e.touches[0].clientX + e.touches[1].clientX) / 2;
      cy = (e.touches[0].clientY + e.touches[1].clientY) / 2;
    };
    const onTouchMove = (e: TouchEvent) => {
      if (!pinching || e.touches.length !== 2) return;
      e.preventDefault();
      const ratio = distance(e) / start;
      if (ratio > 1.3 || ratio < 0.77) {
        if (step(ratio > 1 ? 1 : -1, cx, cy)) start = distance(e);
        return;
      }
      const atEnd = (levelRef.current === 3 && ratio > 1) || (levelRef.current === 0 && ratio < 1);
      live(1 + (ratio - 1) * (atEnd ? 0.12 : 0.55));
    };
    const onTouchEnd = (e: TouchEvent) => {
      if (pinching && e.touches.length < 2) {
        pinching = false;
        settle(true);
      }
    };
    const onWheel = (e: WheelEvent) => {
      if (!e.ctrlKey || openRef.current !== null || !inside(e.target)) return;
      e.preventDefault();
      wheel -= e.deltaY;
      window.clearTimeout(wheelTimer);
      wheelTimer = window.setTimeout(() => (wheel = 0), 240);
      if (Math.abs(wheel) > 30 && step(wheel > 0 ? 1 : -1, e.clientX, e.clientY)) wheel = 0;
    };
    type Gesture = Event & { scale: number; clientX: number; clientY: number };
    let gesturing = false;
    const onGestureStart = (e: Event) => {
      gesturing = inside(e.target) && openRef.current === null;
      if (!gesturing) return;
      e.preventDefault();
      gestureBase = 1;
      cx = (e as Gesture).clientX;
      cy = (e as Gesture).clientY;
    };
    const onGestureChange = (e: Event) => {
      if (!gesturing) return;
      e.preventDefault();
      const scale = (e as Gesture).scale / gestureBase;
      if ((scale > 1.3 || scale < 0.77) && step(scale > 1 ? 1 : -1, cx, cy)) gestureBase = (e as Gesture).scale;
    };

    canvas.addEventListener("touchstart", onTouchStart, { passive: true });
    canvas.addEventListener("touchmove", onTouchMove, { passive: false });
    canvas.addEventListener("touchend", onTouchEnd);
    canvas.addEventListener("touchcancel", onTouchEnd);
    window.addEventListener("wheel", onWheel, { passive: false });
    window.addEventListener("gesturestart", onGestureStart);
    window.addEventListener("gesturechange", onGestureChange);
    return () => {
      canvas.removeEventListener("touchstart", onTouchStart);
      canvas.removeEventListener("touchmove", onTouchMove);
      canvas.removeEventListener("touchend", onTouchEnd);
      canvas.removeEventListener("touchcancel", onTouchEnd);
      window.removeEventListener("wheel", onWheel);
      window.removeEventListener("gesturestart", onGestureStart);
      window.removeEventListener("gesturechange", onGestureChange);
      window.clearTimeout(wheelTimer);
    };
  }, [zoomTo]);

  // Where you are: the year (and month) at the top of the screen, for the pill and the rail; the
  // rail and the zoom bar show only once the timeline fills the screen.
  useEffect(() => {
    let frame = 0;
    const update = () => {
      frame = 0;
      const canvas = canvasRef.current;
      // On while the timeline fills the screen; off again once it has gone up past the middle (the notes below it on the
      // selection home), so the years and the date pill don't sit over what follows.
      const box = canvas?.getBoundingClientRect();
      setActive(!!box && box.top < window.innerHeight * 0.3 && box.bottom > window.innerHeight * 0.5);
      let current: HTMLElement | null = null;
      for (const el of document.querySelectorAll<HTMLElement>("[data-when]")) {
        if (el.getBoundingClientRect().top <= 104) current = el;
        else break;
      }
      // The pill shows once the year's own heading has gone up under the bar (in the life view, as soon as it scrolls).
      const gone = current ? current.getBoundingClientRect().top < (levelRef.current === 0 ? 200 : -40) : false;
      const next = current?.dataset.when ? { label: current.dataset.when, year: Number(current.dataset.year), pill: gone } : null;
      setWhere((prev) => (prev?.label === next?.label && prev?.pill === next?.pill ? prev : next));
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    frame = requestAnimationFrame(update);
    window.addEventListener("scroll", onScroll, { passive: true });
    window.addEventListener("resize", onScroll);
    return () => {
      window.removeEventListener("scroll", onScroll);
      window.removeEventListener("resize", onScroll);
      cancelAnimationFrame(frame);
    };
  }, [level, rows]);

  /** On a computer, the memory beside the timeline (components/SidePeek.tsx), and the one on show in it. */
  // `n`: each tap is asked anew, also for the memory first opened after moving away from it in the panel.
  // `from`: asked from outside the timeline (components/OpenWritten.tsx), what was tapped there.
  const [peek, setPeek] = useState<{ id: string; n: number; from?: string } | null>(null);
  const [peekAt, setPeekAt] = useState<string | null>(null);

  /**
   * Open a memory "Up close" (app/m/[id], components/UpClose.tsx): the closest distance, in place, the
   * tapped photo growing into it. On a computer it opens beside the timeline instead, unless asked for
   * as a full page (`full`). A demo copy (which has no page) opens over the canvas.
   */
  const openItem = useCallback(
    (id: string, from: HTMLElement | null, full = false) => {
      const index = indexOf.get(id);
      if (index === undefined) return;
      const item = ordered[index];
      // A story opens with all its words at once: its first lines were already read here.
      if (item.kind === "story" && !item.sim) markReadAll(item.memoryId);
      if (!item.sim && !full && window.matchMedia(PEEK_MEDIA).matches) {
        setPeek((was) => ({ id: item.memoryId, n: (was?.n ?? 0) + 1 }));
        return;
      }
      // A note written to them opens on its own page (app/notes/[id]); the way back comes to it here.
      if (isNoteId(item.memoryId)) {
        try {
          window.sessionStorage.setItem(ANCHOR_KEY, JSON.stringify({ id: item.id, level: levelRef.current, at: Date.now() }));
        } catch {
          // Without session storage the way back starts at the top.
        }
        dropSpot();
        router.push(pageHref(item.memoryId));
        return;
      }
      if (!item.sim) {
        dropSpot();
        try {
          window.sessionStorage.setItem(ANCHOR_KEY, JSON.stringify({ id: item.memoryId, level: levelRef.current, at: Date.now() }));
          window.sessionStorage.setItem(OPENING_KEY, "1");
        } catch {
          // Without session storage the way back starts at the top.
        }
        const href = `/m/${item.memoryId}`;
        document.documentElement.dataset.vt = "1";
        const media = from?.querySelector<HTMLElement>("[data-media]") ?? from;
        const doc = document as TransitionDoc;
        if (!media || !doc.startViewTransition || reducedMotion()) {
          router.push(href);
          return;
        }
        media.style.viewTransitionName = "open-media";
        doc
          .startViewTransition(
            () =>
              new Promise<void>((resolve) => {
                window.__upCloseShown = () => {
                  media.style.viewTransitionName = "";
                  resolve();
                };
                router.push(href);
                window.setTimeout(resolve, 1600);
              }),
          )
          .finished.catch(() => {})
          .finally(() => (media.style.viewTransitionName = ""));
        return;
      }
      window.history.pushState(null, "", urlWith(id));
      pushed.current = true;
      const media = from?.querySelector<HTMLElement>("[data-media]") ?? from;
      const doc = document as TransitionDoc;
      const show = () => {
        if (media) media.style.viewTransitionName = "";
        flushSync(() => setOpen(index));
      };
      if (!media || !doc.startViewTransition || reducedMotion()) {
        show();
        return;
      }
      media.style.viewTransitionName = "open-media";
      doc.startViewTransition(show);
    },
    [indexOf, ordered, router],
  );

  /** From the panel: the memory on show there, as a full page (its tile growing into it, as before). */
  const peekFull = useCallback(
    (memoryId: string) => {
      const item = ordered.find((entry) => entry.memoryId === memoryId);
      // A note: "See it on the wall", among all the others; once the page has its width back
      // (the panel's room, app/globals.css), so it lands on it.
      if (isNoteId(memoryId)) {
        setPeek(null);
        setPeekAt(null);
        const href = item?.href ?? pageHref(memoryId);
        window.setTimeout(() => {
          if (!href.startsWith("#")) return void window.location.assign(href);
          // At once, and once more after the timeline on the way has drawn itself (a smooth scroll stops halfway).
          const go = () => document.getElementById(href.slice(1))?.scrollIntoView({ block: "start" });
          go();
          window.setTimeout(go, 450);
        }, 300);
        return;
      }
      if (!item) {
        setPeek(null);
        router.push(`/m/${memoryId}`);
        return;
      }
      openItem(item.id, document.querySelector<HTMLElement>(`[data-tid="${CSS.escape(item.id)}"]`), true);
    },
    [ordered, openItem, router],
  );
  const closePeek = useCallback(() => {
    setPeek(null);
    setPeekAt(null);
  }, []);

  // Asked from outside the timeline (the newest words at the top of the home page, all of them at its
  // end, components/OpenWritten.tsx): on a computer it opens here beside the timeline too.
  useEffect(() => {
    const onAsk = (event: Event) => {
      const ask = (event as CustomEvent<PeekAsk>).detail;
      if (!ask || !window.matchMedia(PEEK_MEDIA).matches) return;
      ask.handled = true;
      // What was on show before is forgotten, so the timeline does not move to it while this one comes.
      setPeekAt(null);
      setPeek((was) => ({ id: ask.id, n: (was?.n ?? 0) + 1, from: ask.from }));
    };
    window.addEventListener(PEEK_EVENT, onAsk);
    return () => window.removeEventListener(PEEK_EVENT, onAsk);
  }, []);

  // The memory on show beside the timeline is marked on it, and brought into view when out of sight.
  useEffect(() => {
    if (!peek || !peekAt) return;
    // Opened from outside the timeline: what was tapped there is marked, and the page stays where it is.
    if (peek.from && peekAt === peek.id) {
      const spot = document.getElementById(peek.from);
      if (!spot) return;
      spot.dataset.peekOn = "";
      return () => {
        delete spot.dataset.peekOn;
      };
    }
    const item = ordered.find((entry) => entry.memoryId === peekAt);
    const tile = item ? document.querySelector<HTMLElement>(`[data-tid="${CSS.escape(item.id)}"]`) : null;
    if (!tile) return;
    tile.dataset.peekOn = "";
    const rect = tile.getBoundingClientRect();
    if (rect.bottom < 70 || rect.top > window.innerHeight) tile.scrollIntoView({ block: "center", behavior: reducedMotion() ? "auto" : "smooth" });
    return () => {
      delete tile.dataset.peekOn;
    };
  }, [peek, peekAt, ordered]);

  /** Closer: one distance in; from Moments, the memory in the middle of the screen opens Up close. */
  const closer = useCallback(() => {
    if (levelRef.current < 3) return zoomTo(levelRef.current + 1, null);
    let best: HTMLElement | null = null;
    let bestDistance = Infinity;
    for (const el of document.querySelectorAll<HTMLElement>("[data-tid]")) {
      const rect = el.getBoundingClientRect();
      if (rect.bottom < 0 || rect.top > window.innerHeight) continue;
      const distance = Math.hypot(rect.left + rect.width / 2 - window.innerWidth / 2, rect.top + rect.height / 2 - window.innerHeight / 2);
      if (distance < bestDistance) {
        bestDistance = distance;
        best = el;
      }
    }
    if (best?.dataset.tid) openItem(best.dataset.tid, best);
  }, [zoomTo, openItem]);

  /** Close it, the photo going back to its place in the canvas (scrolled into view if needed). */
  const closeVisual = useCallback(() => {
    const index = openRef.current;
    if (index === null) return;
    const id = ordered[index]?.id;
    pushed.current = false;
    let media: HTMLElement | null = null;
    const hide = () => {
      flushSync(() => setOpen(null));
      const tile = id ? document.querySelector<HTMLElement>(`[data-tid="${CSS.escape(id)}"]`) : null;
      if (!tile) return;
      const rect = tile.getBoundingClientRect();
      if (rect.top < 90 || rect.bottom > window.innerHeight - 130) window.scrollBy(0, rect.top - window.innerHeight / 2 + rect.height / 2);
      media = tile.querySelector<HTMLElement>("[data-media]") ?? tile;
      media.style.viewTransitionName = "open-media";
    };
    const clear = () => {
      if (media) (media as HTMLElement).style.viewTransitionName = "";
    };
    const doc = document as TransitionDoc;
    if (!doc.startViewTransition || reducedMotion()) {
      hide();
      clear();
      return;
    }
    doc.startViewTransition(hide).finished.catch(() => {}).finally(clear);
  }, [ordered]);

  const close = useCallback(() => {
    if (pushed.current) window.history.back();
    else {
      window.history.replaceState(window.history.state, "", urlWith(null));
      closeVisual();
    }
  }, [closeVisual]);

  const move = useCallback(
    (dir: 1 | -1) => {
      const index = openRef.current;
      if (index === null) return;
      const next = index + dir;
      if (next < 0 || next >= ordered.length) return;
      window.history.replaceState(window.history.state, "", urlWith(ordered[next].id));
      setOpen(next);
    },
    [ordered],
  );

  // The phone's back button closes the memory (and forward, or a #m= link, opens one).
  useEffect(() => {
    const onPop = () => {
      const id = idInAddress();
      const index = id ? indexOf.get(id) : undefined;
      if (index === undefined) closeVisual();
      else {
        pushed.current = true;
        setOpen(index);
      }
    };
    window.addEventListener("popstate", onPop);
    return () => window.removeEventListener("popstate", onPop);
  }, [indexOf, closeVisual]);

  // Keys: + and − zoom; with a memory open, Esc closes and the arrows move through time.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if (openRef.current !== null) {
        if (e.key === "Escape") close();
        else if (e.key === "ArrowRight") move(rtl ? -1 : 1);
        else if (e.key === "ArrowLeft") move(rtl ? 1 : -1);
        return;
      }
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "+" || e.key === "=") closer();
      else if (e.key === "-" || e.key === "_") zoomTo(levelRef.current - 1, null);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [close, closer, move, rtl, zoomTo]);

  // Nothing scrolls behind an open memory.
  useEffect(() => {
    if (open === null) return;
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = before;
    };
  }, [open]);

  // The rail: drag along the life to fly through the years.
  const share = (year: number) => (to === from ? 0 : (year - from) / (to - from));
  const yearAt = (clientY: number) => {
    const rect = railRef.current!.getBoundingClientRect();
    const p = Math.min(1, Math.max(0, (clientY - rect.top) / rect.height));
    return { year: Math.round(from + p * (to - from)), exact: from + p * (to - from), top: p * rect.height };
  };
  /**
   * Where a moment of the life is on the page: the top of its year (or of the empty years it falls
   * in), and between one year and the next as far along as it is, so dragging glides instead of
   * jumping from year to year.
   */
  const placeOf = (exact: number): number | null => {
    const sections = [...document.querySelectorAll<HTMLElement>("[data-from]")];
    let at = -1;
    for (let i = 0; i < sections.length; i++) {
      if (Number(sections[i].dataset.from) <= exact) at = i;
      else break;
    }
    if (at < 0) return null;
    const topOf = (el: HTMLElement) => el.getBoundingClientRect().top + window.scrollY;
    const start = topOf(sections[at]);
    const next = sections[at + 1];
    if (!next) return start;
    const a = Number(sections[at].dataset.from);
    const b = Number(next.dataset.from);
    const along = b > a ? Math.min(1, Math.max(0, (exact - a) / (b - a))) : 0;
    return start + along * (topOf(next) - start);
  };
  /** To a year: gliding there for a tap or a key, at once while a finger or the mouse drags. */
  const jump = (year: number, glide = false) => {
    const top = placeOf(year);
    if (top === null) return;
    if (!glide || reducedMotion()) {
      window.scrollTo({ top: top - 76 });
      return;
    }
    window.scrollTo({ top: top - 76, behavior: "smooth" });
    // Memories drawn on the way change the page's length: where the glide ends, the year is put right.
    window.addEventListener(
      "scrollend",
      () => {
        const again = placeOf(year);
        if (again !== null && Math.abs(window.scrollY - (again - 76)) > 12) window.scrollTo({ top: again - 76 });
      },
      { once: true },
    );
  };
  // On a computer, the year under the mouse on the rail: shown beside it, and a click goes there.
  const [hoverAt, setHoverAt] = useState<{ year: number; top: number } | null>(null);
  const pointing = drag ?? hoverAt;
  const decades: number[] = [];
  for (let d = Math.ceil(from / 10) * 10; d <= to; d += 10) decades.push(d);
  const filled = rows.flatMap((row) => (row.kind === "year" ? [row.year] : []));
  const current = open !== null ? ordered[open] : null;
  const showTools = active && open === null;

  if (all.length === 0) return null;

  return (
    <PersonName.Provider value={name}>
    <Faces.Provider value={faces}>
    <Drawn.Provider value={drawn}>
    <section ref={canvasRef} aria-label={t.nav.timeline} className="relative mt-14" style={{ touchAction: "pan-y" }}>
      <div className="px-4 pb-44 pe-12 md:px-0 md:pe-16">
        <div className="flex flex-wrap items-baseline justify-between gap-x-4 gap-y-2">
          <h2 className="text-xl font-semibold tracking-tight">{t.nav.timeline}</h2>
          {demo && (
            <Link
              href={simulate ? "/" : "/?sim=1"}
              scroll={false}
              className="rounded-full bg-raised px-2.5 py-1 text-xs font-medium text-soft hover:text-ink"
            >
              {simulate ? t.time.simOff : t.time.simOn}
            </Link>
          )}
        </div>
        <p className="mt-1.5 max-w-md text-[13px] leading-snug text-soft">{t.time.hint}</p>
        {contributors.length > 1 && (
          <label className="mt-3 inline-flex items-center gap-2 rounded-full bg-raised py-1 pe-1 ps-3 text-xs font-medium text-soft">
            {t.time.who}
            <select
              value={who ?? ""}
              onChange={(event) => setWho(event.target.value || null)}
              className="rounded-full bg-card px-2.5 py-1 text-xs font-medium text-ink ring-1 ring-line"
            >
              <option value="">{t.time.everyone}</option>
              {contributors.map((person) => (
                <option key={person.id} value={person.id}>
                  {person.name}
                </option>
              ))}
            </select>
          </label>
        )}

        <div ref={wrapRef} className={level === 0 ? "mt-6" : "mt-2"}>
          {rows.map((row) =>
            row.kind === "gap" ? (
              <GapRow key={`g${row.from}`} from={row.from} to={row.to} level={level} t={t} />
            ) : row.kind === "undated" ? (
              <section key="undated" data-from={to + 1} data-year={to + 1} data-when={t.time.undated} className={level === 0 ? "pt-5" : "pt-14"}>
                <h3 data-anchor="undated" className={level === 0 ? "mb-2 text-xs font-semibold text-soft" : "mb-3 text-2xl font-semibold tracking-tight"}>
                  {t.time.undated}
                </h3>
                <div className={`grid ${GRID[level]}`}>
                  <Cells items={row.items} level={level} render={(item) => <Tile key={item.id} item={item} level={level} named={named.has(item.id)} lang={lang} onOpen={openItem} />} />
                </div>
              </section>
            ) : (
              <YearRow
                key={row.year}
                row={row}
                level={level}
                age={ageOf(row.year)}
                t={t}
                lang={lang}
                named={named}
                eventOf={eventOf}
                titles={titles}
                onOpen={openItem}
                onYear={zoomYear}
              />
            ),
          )}
          {/* The later years are on their way (`later`): a quiet line where they will be. */}
          {waiting && (
            <p role="status" className="mt-10 animate-pulse text-sm text-soft">
              {t.time.loadingMore}
            </p>
          )}
        </div>
      </div>

      {/* Where you are. */}
      <div
        aria-hidden={!where?.pill}
        data-peek-center
        className={`glass pointer-events-none fixed left-1/2 top-[66px] z-20 -translate-x-1/2 rounded-full px-3.5 py-1.5 text-[13px] font-semibold shadow-[var(--shadow)] ring-1 ring-line/70 transition-opacity duration-200 ${
          showTools && where?.pill ? "opacity-100" : "opacity-0"
        }`}
      >
        {where?.label}
      </div>

      {/* The life rail: only its handle moves, so a thumb scrolling along the edge never grabs it. */}
      <div
        ref={railRef}
        aria-hidden={!showTools}
        className={`pointer-events-none fixed end-0 top-[84px] z-20 w-11 select-none transition-opacity duration-300 min-[1120px]:bottom-10 md:w-16 ${menu ? "bottom-[124px]" : "bottom-[72px]"} ${
          showTools ? "opacity-100" : "opacity-0"
        }`}
      >
        <span className="absolute inset-y-0 end-4 w-px bg-gradient-to-b from-line via-faint/50 to-glow md:end-6" />
        {/* On a computer the whole rail answers the mouse: the year under it shows beside it, a click glides there. */}
        <div
          aria-hidden="true"
          onPointerMove={(e) => setHoverAt(yearAt(e.clientY))}
          onPointerLeave={() => setHoverAt(null)}
          onClick={(e) => jump(yearAt(e.clientY).exact, true)}
          className={`absolute inset-y-0 end-0 hidden w-12 cursor-pointer md:end-1.5 [@media(hover:hover)_and_(pointer:fine)]:block ${showTools ? "pointer-events-auto" : ""}`}
        />
        {hoverAt && !drag && (
          <span
            aria-hidden="true"
            className="pointer-events-none absolute end-[12px] h-[9px] w-[9px] -translate-y-1/2 rounded-full bg-glow ring-2 ring-paper md:end-[20px]"
            style={{ top: hoverAt.top }}
          />
        )}
        {filled.map((year) => (
          <span key={year} className="absolute end-[15px] h-[3px] w-[3px] -translate-y-1/2 rounded-full bg-ink/45 md:end-[23px]" style={{ top: `${share(year) * 100}%` }} />
        ))}
        {/* Each decade is a way there: a tap goes to that year (or the nearest before it with memories). */}
        {decades.map((decade) => (
          <button
            key={decade}
            type="button"
            tabIndex={showTools ? 0 : -1}
            aria-label={t.time.toDecade(decade)}
            onClick={() => jump(decade, true)}
            onPointerEnter={() => setHoverAt(null)}
            className={`absolute end-5 -translate-y-1/2 cursor-pointer rounded-full px-1.5 py-1 text-[10px] font-medium tabular-nums text-faint transition-[color,background-color,box-shadow,transform] duration-150 hover:scale-[1.15] hover:bg-card hover:font-semibold hover:text-ink hover:shadow-[var(--shadow)] hover:ring-1 hover:ring-glow/50 focus-visible:text-ink focus-visible:outline-2 focus-visible:outline-glow md:end-8 md:text-[11px] ${
              showTools ? "pointer-events-auto" : ""
            }`}
            style={{ top: `${share(decade) * 100}%`, touchAction: "pan-y" }}
          >
            {decade}
          </button>
        ))}
        {died !== null && (
          <span className="absolute end-[13px] h-2 w-2 -translate-y-1/2 rounded-full bg-glow shadow-[0_0_12px_3px_var(--glow)] md:end-[21px]" style={{ top: `${share(died) * 100}%` }} />
        )}
        <button
          type="button"
          role="slider"
          aria-label={t.time.rail}
          aria-valuemin={from}
          aria-valuemax={to}
          aria-valuenow={drag?.year ?? where?.year ?? from}
          tabIndex={showTools ? 0 : -1}
          onKeyDown={(e) => {
            const now = where?.year ?? from;
            if (e.key === "ArrowDown" || e.key === "PageDown") jump(Math.min(to, now + (e.key === "PageDown" ? 10 : 1)), true);
            else if (e.key === "ArrowUp" || e.key === "PageUp") jump(Math.max(from, now - (e.key === "PageUp" ? 10 : 1)), true);
            else return;
            e.preventDefault();
          }}
          onPointerDown={(e) => {
            e.currentTarget.setPointerCapture(e.pointerId);
            setHoverAt(null);
            setDrag(yearAt(e.clientY));
          }}
          onPointerMove={(e) => {
            if (!drag) return;
            // Every move, not only a new year: the page glides along with the finger.
            const at = yearAt(e.clientY);
            jump(at.exact);
            setDrag(at);
          }}
          onPointerUp={() => setDrag(null)}
          onPointerCancel={() => setDrag(null)}
          style={{ top: drag ? drag.top : `${share(where?.year ?? from) * 100}%` }}
          className={`absolute end-0 grid h-12 w-10 -translate-y-1/2 cursor-grab touch-none place-items-center outline-none active:cursor-grabbing md:end-1.5 ${
            showTools ? "pointer-events-auto" : ""
          } ${drag ? "" : "transition-[top] duration-150"}`}
        >
          <span className="glass grid h-9 w-[22px] place-items-center rounded-full shadow-[var(--shadow)] ring-1 ring-line/80">
            <span className="h-4 w-[3px] rounded-full bg-ink" />
          </span>
        </button>
        {pointing && (
          <span
            className="glass pointer-events-none absolute end-12 -translate-y-1/2 whitespace-nowrap rounded-full px-3.5 py-1.5 text-sm font-semibold shadow-[var(--shadow-lift)] ring-1 ring-line/70 md:end-16"
            style={{ top: pointing.top }}
          >
            <span className="tabular-nums">{pointing.year}</span>
            {ageOf(pointing.year) !== null && <span className="font-medium text-soft"> · {t.timeline.age(ageOf(pointing.year)!)}</span>}
          </span>
        )}
      </div>

      {/* The distances. */}
      <div
        data-peek-center
        className={`hide-on-scroll safe-bottom fixed left-1/2 z-30 -translate-x-1/2 transition-[opacity,transform] duration-300 min-[1120px]:bottom-6 ${menu ? "bottom-[92px]" : "bottom-3"} ${
          showTools ? "opacity-100" : "pointer-events-none translate-y-3 opacity-0"
        }`}
        aria-hidden={!showTools}
      >
        <div className="glass flex items-center gap-0.5 rounded-full p-1 shadow-[var(--shadow-lift)] ring-1 ring-line/70">
          <button
            type="button"
            aria-label={t.time.zoomOut}
            disabled={level === 0}
            tabIndex={showTools ? 0 : -1}
            onClick={() => zoomTo(level - 1, null)}
            className="grid h-9 w-9 place-items-center rounded-full text-lg font-medium text-ink hover:bg-raised disabled:opacity-30"
          >
            −
          </button>
          {t.time.levels.map((name, index) => (
            <button
              key={name}
              type="button"
              aria-pressed={level === index}
              tabIndex={showTools ? 0 : -1}
              onClick={() => zoomTo(index, null)}
              className={`whitespace-nowrap rounded-full px-2.5 py-1.5 text-[13px] font-medium transition-colors md:px-3.5 ${
                level === index ? "bg-ink text-paper" : "text-soft hover:text-ink"
              }`}
            >
              {name}
            </button>
          ))}
          <button
            type="button"
            aria-label={t.time.zoomIn}
            tabIndex={showTools ? 0 : -1}
            onClick={closer}
            className="grid h-9 w-9 place-items-center rounded-full text-lg font-medium text-ink hover:bg-raised disabled:opacity-30"
          >
            +
          </button>
        </div>
      </div>

      {current && (
        <Sheet
          item={current}
          index={open!}
          total={ordered.length}
          age={ageOf(current.year)}
          lang={lang}
          t={t}
          rtl={rtl}
          prev={open! > 0 ? ordered[open! - 1] : null}
          next={open! < ordered.length - 1 ? ordered[open! + 1] : null}
          viewer={viewer}
          onClose={close}
          onMove={move}
        />
      )}
      {peek && (
        <SidePeek
          id={peek.id}
          ask={peek.n}
          labels={{ title: t.upClose.side, close: t.common.close, full: t.upClose.fullPage, opening: t.common.opening, wall: t.upClose.seeOnWall }}
          onClose={closePeek}
          onFull={peekFull}
          onAt={setPeekAt}
        />
      )}
    </section>
    </Drawn.Provider>
    </Faces.Provider>
    </PersonName.Provider>
  );
}

type Segment = { kind: "plain"; items: TimeItem[] } | { kind: "event"; event: TimeEvent; items: TimeItem[] };

/** A year's memories in time, with days that belong together kept as one group. */
function segmentsOf(list: TimeItem[], eventOf: Map<string, TimeEvent>): Segment[] {
  const out: Segment[] = [];
  for (const item of list) {
    const event = eventOf.get(item.id);
    const last = out[out.length - 1];
    if (event) {
      if (last?.kind === "event" && last.event.key === event.key) last.items.push(item);
      else out.push({ kind: "event", event, items: [item] });
    } else if (last?.kind === "plain") last.items.push(item);
    else out.push({ kind: "plain", items: [item] });
  }
  return out;
}

function YearRow({
  row,
  level,
  age,
  t,
  lang,
  named,
  eventOf,
  titles,
  onOpen,
  onYear,
}: {
  row: Extract<Row, { kind: "year" }>;
  level: TimeLevel;
  age: number | null;
  t: Messages;
  lang: Lang;
  named: Set<string>;
  eventOf: Map<string, TimeEvent>;
  titles: Record<string, EventTitle>;
  onOpen: (id: string, from: HTMLElement | null) => void;
  onYear: (year: number) => void;
}) {
  const when = age !== null ? `${row.year} · ${t.timeline.age(age)}` : String(row.year);
  const tile = (item: TimeItem, chip?: string) => (
    <Tile key={item.id} item={item} level={level} named={named.has(item.id)} lang={lang} onOpen={onOpen} chip={chip} />
  );

  if (level === 0) {
    return (
      <div data-from={row.year} data-year={row.year} data-when={when} className="flex items-start gap-3 py-[2px]">
        <button
          type="button"
          data-anchor={`y-${row.year}`}
          onClick={() => onYear(row.year)}
          className="w-10 shrink-0 pt-[3px] text-start leading-none tabular-nums hover:text-glow md:w-12"
        >
          <span className="block text-[12px] font-semibold">{row.year}</span>
          {age !== null && <span className="mt-0.5 block text-[10px] text-faint">{age}</span>}
        </button>
        <div className={`grid min-w-0 flex-1 ${GRID[0]}`}>
          <Cells items={row.items} level={level} render={(item) => tile(item)} />
        </div>
      </div>
    );
  }

  const segments = level === 1 ? [] : segmentsOf(row.items, eventOf);
  const event = (segment: Extract<Segment, { kind: "event" }>, index: number, children: React.ReactNode) => (
    <EventBlock key={`e${segment.event.key}-${index}`} event={segment.event} titles={titles} level={level} lang={lang} t={t} year={row.year}>
      {children}
    </EventBlock>
  );

  // Months: the month written on its first memory, so months don't break the rows.
  const chips = new Map<string, string>();
  if (level === 2) for (const { month, items } of row.months) if (items[0]) chips.set(items[0].id, month !== null ? monthName(month, lang, "short") : "?");

  return (
    <section data-from={row.year} data-year={row.year} data-when={when} className="pt-10">
      <button type="button" data-anchor={`y-${row.year}`} onClick={() => onYear(row.year)} disabled={level === 3} className="group mb-3 flex items-baseline gap-3 text-start">
        <span className="font-display text-[44px] leading-none tabular-nums group-enabled:group-hover:text-glow md:text-6xl">{row.year}</span>
        <span className="text-sm font-medium text-soft">{[age !== null ? t.timeline.age(age) : "", t.count.memories(row.items.length)].filter(Boolean).join(" · ")}</span>
      </button>
      {level === 1 ? (
        <div className={`grid ${GRID[1]}`}>
          <Cells items={row.items} level={level} render={(item) => tile(item)} />
        </div>
      ) : level === 2 ? (
        segments.map((segment, index) =>
          segment.kind === "event" ? (
            event(segment, index, <Cells items={segment.items} level={level} render={(item) => tile(item)} />)
          ) : (
            <div key={`p${index}`} className={`grid ${GRID[2]} ${index > 0 ? "mt-3" : ""}`}>
              <Cells items={segment.items} level={level} render={(item) => tile(item, chips.get(item.id))} />
            </div>
          ),
        )
      ) : (
        segments.map((segment, index) =>
          segment.kind === "event" ? (
            event(segment, index, <Cells items={segment.items} level={level} render={(item) => tile(item)} />)
          ) : (
            byMonth(segment.items).map(({ month, items }) => (
              <div
                key={`p${index}-${month ?? "none"}`}
                data-year={row.year}
                data-when={month !== null ? `${monthName(month, lang)} ${row.year}${age !== null ? ` · ${t.timeline.age(age)}` : ""}` : when}
                className="mt-5 first-of-type:mt-2"
              >
                <h3 className="mb-2 text-sm font-semibold text-soft">{month !== null ? monthName(month, lang) : t.timeline.sometimeInYear(row.year)}</h3>
                <div className={`grid ${GRID[3]}`}>
                  <Cells items={items} level={level} render={(item) => tile(item)} />
                </div>
              </div>
            ))
          ),
        )
      )}
    </section>
  );
}

/** A grid's memories, in groups drawn as they come near the screen (see Drawn). */
function Cells({ items, level, render }: { items: TimeItem[]; level: TimeLevel; render: (item: TimeItem) => React.ReactNode }) {
  const size = CHUNK[level];
  const chunks: TimeItem[][] = [];
  for (let i = 0; i < items.length; i += size) chunks.push(items.slice(i, i + size));
  return chunks.map((chunk) => <Chunk key={chunk[0].id} items={chunk} level={level} render={render} />);
}

function Chunk({ items, level, render }: { items: TimeItem[]; level: TimeLevel; render: (item: TimeItem) => React.ReactNode }) {
  const drawn = useContext(Drawn);
  const [seen, setSeen] = useState(false);
  const shown = seen || drawn.first.has(items[0].id) || items.some((item) => drawn.now.has(item.id));
  const ref = useRef<HTMLDivElement>(null);
  // Its height while still empty, when it is drawn above the screen (to keep the screen still).
  const was = useRef<number | null>(null);
  const extent = () => {
    const first = ref.current?.firstElementChild;
    const last = ref.current?.lastElementChild;
    if (!first || !last) return null;
    const top = first.getBoundingClientRect().top;
    return { top, height: last.getBoundingClientRect().bottom - top };
  };
  useEffect(() => {
    const cells = ref.current?.children;
    if (shown || !cells?.length) return;
    const io = new IntersectionObserver(
      (entries) => {
        if (!entries.some((entry) => entry.isIntersecting)) return;
        io.disconnect();
        const box = extent();
        was.current = box && box.top < 0 ? box.height : null;
        setSeen(true);
      },
      { rootMargin: "200% 0px" },
    );
    for (const cell of cells) io.observe(cell);
    return () => io.disconnect();
  }, [shown]);
  useLayoutEffect(() => {
    const before = was.current;
    was.current = null;
    if (before === null || !shown || keepsPlace()) return;
    const box = extent();
    if (box && box.height !== before) window.scrollBy(0, box.height - before);
  }, [shown]);
  return (
    <div ref={ref} className="contents">
      {items.map((item) => (shown ? render(item) : <Ghost key={item.id} item={item} level={level} />))}
    </div>
  );
}

/** The space a memory takes before it is drawn: its size at this distance (near enough), nothing in it. */
function Ghost({ item, level }: { item: TimeItem; level: TimeLevel }) {
  if (level < 3) return <div aria-hidden="true" className={`${ROUND[level]} aspect-square bg-line/25`} />;
  const lines = (text: string, max: number, perLine = 40) => Math.min(max, Math.ceil(text.length / perLine));
  if (item.kind === "photo" || item.kind === "video") {
    const words = [item.title, item.text].filter(Boolean).join(" · ");
    return (
      <div aria-hidden="true">
        <div style={{ aspectRatio: String(item.ratio) }} className="rounded-[var(--radius)] bg-line/25" />
        {words && <div style={{ height: 10 + lines(words, 3) * 20 }} />}
        <div className="h-[22px]" />
      </div>
    );
  }
  if (item.kind === "story" || item.kind === "note") {
    const story = item.kind === "story";
    const height = 56 + 26 + (item.title ? 40 : 0) + lines(item.text, 6, story ? 64 : 40) * 26 + 58;
    return <div aria-hidden="true" style={{ height }} className={`rounded-[var(--radius)] bg-line/25 ${story ? "md:col-span-2" : ""}`} />;
  }
  const height =
    item.kind === "chat"
        ? 130 + Math.min(6, item.thread?.length ?? 0) * 48
        : 110 + (item.text ? 16 + lines(item.text, 4) * 20 : 0);
  return <div aria-hidden="true" style={{ height }} className="rounded-[var(--radius)] bg-line/25" />;
}

function byMonth(list: TimeItem[]): { month: number | null; items: TimeItem[] }[] {
  const out: { month: number | null; items: TimeItem[] }[] = [];
  for (const item of list) {
    const last = out[out.length - 1];
    if (last && last.month === item.month) last.items.push(item);
    else out.push({ month: item.month, items: [item] });
  }
  return out;
}

/**
 * Days that belong together, as one group with its name (kept, suggested by the AI, or else its
 * place or dates), its dates, how many, and the faces of who added to it. Anyone can name it.
 */
function EventBlock({
  event,
  titles,
  level,
  lang,
  t,
  year,
  children,
}: {
  event: TimeEvent;
  titles: Record<string, EventTitle>;
  level: TimeLevel;
  lang: Lang;
  t: Messages;
  year: number;
  children: React.ReactNode;
}) {
  const kept = keptTitle(event, titles);
  // An empty kept name means the AI was asked and found none: the group keeps its place or dates.
  const name = kept ? kept.title.names[lang] || kept.title.title || null : null;
  const range = formatDayRange(event.from, event.to, lang);
  // A trip away without a name of its own is called by its place, or else by its country.
  const label = name ?? event.place ?? (event.countries[0] ? countryName(event.countries[0], lang) : null) ?? range;
  const [editing, setEditing] = useState(false);
  const [value, setValue] = useState(name ?? "");
  const [pending, start] = useTransition();

  return (
    <div data-year={year} data-when={label} className={`rounded-[20px] bg-card ring-1 ring-line ${level === 3 ? "mt-6 p-4 md:p-5" : "mt-3 p-2.5 md:p-3"}`}>
      <div className="mb-2.5 flex flex-wrap items-center gap-x-3 gap-y-2 px-0.5">
        {editing ? (
          <form
            onSubmit={(e) => {
              e.preventDefault();
              start(async () => {
                await nameEvent(kept?.day ?? event.key, value);
                setEditing(false);
              });
            }}
            className="flex w-full flex-wrap items-center gap-2"
          >
            <input
              autoFocus
              dir="auto"
              value={value}
              onChange={(e) => setValue(e.target.value)}
              maxLength={80}
              placeholder={t.time.eventName}
              aria-label={t.time.eventRename}
              className="field h-10 min-w-0 flex-1 text-[15px]"
            />
            <button type="submit" disabled={pending} className="btn-primary rounded-full px-4 py-2 text-sm font-medium disabled:opacity-50">
              {pending ? t.common.saving : t.common.save}
            </button>
            <button
              type="button"
              onClick={() => {
                setEditing(false);
                setValue(name ?? "");
              }}
              className="text-sm text-soft hover:text-ink"
            >
              {t.common.cancel}
            </button>
          </form>
        ) : (
          <>
            <h4 dir="auto" className={`font-semibold tracking-tight ${level === 3 ? "text-lg" : "text-[15px]"}`}>
              {label}
            </h4>
            <span className="text-xs text-soft">{[label !== range ? range : null, t.count.memories(event.ids.length)].filter(Boolean).join(" · ")}</span>
            {event.authors.length > 0 && (
              <span className="flex -space-x-1.5 rtl:space-x-reverse" title={event.authors.map((author) => author.name).join(", ")}>
                {event.authors.slice(0, 4).map((author) => (
                  <Avatar key={author.id} name={author.name} src={author.face} size={22} className="ring-2 ring-card" />
                ))}
              </span>
            )}
            <button
              type="button"
              onClick={() => setEditing(true)}
              aria-label={t.time.eventRename}
              title={t.time.eventRename}
              className="ms-auto grid h-8 w-8 place-items-center rounded-full text-soft hover:bg-raised hover:text-ink"
            >
              <EditIcon size={15} />
            </button>
          </>
        )}
      </div>
      <div className={`grid ${GRID[level]}`}>{children}</div>
    </div>
  );
}

function GapRow({ from, to, level, t }: { from: number; to: number; level: TimeLevel; t: Messages }) {
  const range = from === to ? String(from) : `${from}–${to}`;
  if (level === 0) {
    return (
      <div data-from={from} data-year={from} className="flex items-center gap-3 py-2">
        <span data-anchor={`g-${from}`} dir="ltr" className="w-10 shrink-0 text-start text-[10px] tabular-nums text-faint md:w-12">
          {from === to ? from : `${from}–${String(to).slice(2)}`}
        </span>
        <span className="h-0 flex-1 border-t border-dashed border-line" />
      </div>
    );
  }
  return (
    <div data-from={from} data-year={from} className="mt-10 flex flex-wrap items-center gap-x-3 gap-y-2 text-[13px] text-faint">
      <span data-anchor={`g-${from}`} dir="ltr" className="font-medium tabular-nums">
        {range}
      </span>
      <span className="h-0 min-w-8 flex-1 border-t border-dashed border-line" />
      <span>{t.time.nothing}</span>
      <Link href="/add" className="rounded-full bg-raised px-3 py-1 font-medium text-soft hover:text-ink">
        {t.time.add}
      </Link>
    </div>
  );
}

function Tile({
  item,
  level,
  named,
  lang,
  onOpen,
  chip,
}: {
  item: TimeItem;
  level: TimeLevel;
  named: boolean;
  lang: Lang;
  onOpen: (id: string, from: HTMLElement | null) => void;
  /** The month, on the first memory of each month (months distance). */
  chip?: string;
}) {
  const vt = named ? { viewTransitionName: vtName(item.id) } : undefined;
  const label = item.title ?? item.text.slice(0, 80);
  const open = (e: React.MouseEvent<HTMLElement>) => onOpen(item.id, e.currentTarget);
  const person = useContext(PersonName);
  const chatFaces = useChatFaces(item);
  const t = MESSAGES[lang];
  const voiceTag = item.kind === "audio" && item.ownVoice ? t.voice.tag(person) : null;

  if (level < 3 && item.kind === "chat") {
    // A moment from a chat: a few of its words as bubbles; it opens like any memory.
    return (
      <button
        type="button"
        data-tid={item.id}
        data-anchor={`t-${item.id}`}
        onClick={open}
        aria-label={item.title ?? t.moments.readTitle}
        style={vt}
        className={`${ROUND[level]} relative flex aspect-square flex-col overflow-hidden bg-card text-start ring-1 ring-line ${level === 0 ? "items-center justify-center" : level === 1 ? "gap-1 p-1.5 md:p-2" : "gap-1.5 p-2.5 md:p-3"}`}
      >
        {level === 0 ? (
          <CommentIcon size={11} className="text-glow" strokeWidth={2.6} />
        ) : (
          <>
            {chip && <span className="text-[10.5px] font-semibold text-ink">{chip}</span>}
            {level === 2 && item.title && <span dir="auto" className="line-clamp-2 text-[12px] font-semibold leading-snug md:text-[13px]">{item.title}</span>}
            {item.thread && <MiniThread thread={item.thread} count={level === 1 ? 2 : 3} />}
          </>
        )}
      </button>
    );
  }

  if (level < 3) {
    if (item.kind === "audio") {
      // A recording: their own voice is easy to find (orange) at every distance; a story told about them, ink.
      return (
        <button
          type="button"
          data-tid={item.id}
          data-anchor={`t-${item.id}`}
          onClick={open}
          aria-label={[voiceTag, label, formatDuration(item.duration)].filter(Boolean).join(" · ")}
          style={vt}
          className={`${ROUND[level]} relative flex aspect-square flex-col overflow-hidden text-start ${
            level === 0 ? (item.ownVoice ? "items-center justify-center bg-glow" : "items-center justify-center bg-card ring-1 ring-line") : `bg-card ring-1 ring-line ${level === 1 ? "p-1.5 md:p-2" : "p-2.5 md:p-3"}`
          }`}
        >
          {level === 0 ? (
            <VoiceIcon size={11} strokeWidth={3} className={item.ownVoice ? "text-glow-ink" : "text-soft"} />
          ) : (
            <>
              <span className="flex min-h-0 items-start justify-between gap-1">
                {chip ? <span className="text-[10.5px] font-semibold text-ink">{chip}</span> : <span />}
                {voiceTag && level === 2 && (
                  <span className="hidden truncate rounded-full bg-glow-soft px-2 py-0.5 text-[10px] font-semibold text-[#8a4b00] sm:block dark:text-glow">{voiceTag}</span>
                )}
              </span>
              <span className="my-auto flex items-center gap-1.5 md:gap-2">
                <span
                  className={`grid shrink-0 place-items-center rounded-full ${level === 1 ? "h-6 w-6 md:h-7 md:w-7" : "h-8 w-8 md:h-10 md:w-10"} ${item.ownVoice ? "bg-glow text-glow-ink" : "bg-ink text-paper"}`}
                >
                  <PlayIcon size={level === 1 ? 10 : 14} className="translate-x-[0.5px]" />
                </span>
                <Waveform peaks={item.peaks} own={item.ownVoice} className={`${level === 1 ? "h-4" : "h-6 md:h-7"} min-w-0 flex-1`} />
              </span>
              {level === 2 && (
                <span className="block min-w-0">
                  <span dir="auto" className="line-clamp-2 text-[12px] font-medium leading-snug md:text-[13px]">
                    {item.title || item.text || t.voiceReview.untitled}
                  </span>
                  <span className="text-[11px] tabular-nums text-soft">{formatDuration(item.duration)}</span>
                </span>
              )}
            </>
          )}
        </button>
      );
    }
    if (item.kind === "story" || item.kind === "note") {
      // A note keeps its paper and colour from the wall (lib/wall.ts: noteTone); a story the same paper, its mark warm.
      const paper = item.kind === "note" ? `note-${item.tone ?? 0}` : "story-paper";
      return (
        <button
          type="button"
          data-tid={item.id}
          data-anchor={`t-${item.id}`}
          onClick={open}
          aria-label={label}
          style={vt}
          className={`${ROUND[level]} relative block aspect-square overflow-hidden text-start ${paper} ${level === 0 ? "" : "p-2 md:p-2.5"}`}
        >
          {level === 0 && <span className="absolute inset-0 m-auto h-[5px] w-[5px] rounded-full bg-glow" />}
          {level > 0 && (
            <>
              {chip ? (
                <span className="mb-1 block text-[10.5px] font-semibold text-ink">{chip}</span>
              ) : (
                <QuoteIcon size={level === 1 ? 11 : 14} className="note-accent mb-1" />
              )}
              <span
                dir="auto"
                className={`overflow-hidden ${item.title ? "font-semibold text-ink" : "text-ink/85"} ${level === 1 ? "line-clamp-4 text-[10px] leading-[1.3] md:text-[11px]" : "line-clamp-5 text-[12px] leading-snug md:text-[13px]"}`}
              >
                {item.title ?? item.text}
              </span>
            </>
          )}
        </button>
      );
    }
    return (
      <button
        type="button"
        data-tid={item.id}
        data-anchor={`t-${item.id}`}
        onClick={open}
        aria-label={label}
        style={vt}
        className={`${ROUND[level]} relative block aspect-square overflow-hidden bg-print`}
      >
        {item.thumb && (
          // Our own thumbnails (or a video's still): a plain img, no optimizer needed.
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.thumb} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover" />
        )}
        {/* A Live Photo moves when the mouse rests on it (not at the farthest distance, where it is a dot). */}
        {item.kind === "photo" && level > 0 && <HoverLive clip={item.clip} badge={level >= 2} />}
        {item.kind === "video" && level > 0 && (
          <span className="absolute inset-0 m-auto grid h-7 w-7 place-items-center rounded-full bg-black/50 text-white">
            <PlayIcon size={12} />
          </span>
        )}
        {chip && (
          <span className="absolute start-1.5 top-1.5 rounded-full bg-black/45 px-2 py-0.5 text-[10.5px] font-semibold text-white backdrop-blur-md">
            {chip}
          </span>
        )}
      </button>
    );
  }

  const date = formatDate(item, lang);
  const names = item.people.map((person) => person.name).join(", ");
  const meta = (
    <span className="mt-1.5 flex flex-wrap items-center gap-x-2.5 gap-y-0.5 text-xs text-faint">
      {date && <span className="text-soft">{date}</span>}
      {(item.kind === "story" || item.kind === "note" || item.kind === "audio" || item.kind === "chat") && item.author && <bdi className="truncate">{item.author.name}</bdi>}
      {names && <bdi className="truncate">{names}</bdi>}
      {item.place && <bdi className="truncate">{item.place.name}</bdi>}
      {(item.hearted || item.comments > 0) && (
        <span className="inline-flex items-center gap-1.5">
          {item.hearted && <HeartIcon size={13} filled className="text-glow" />}
          {item.comments > 0 && <CommentIcon size={13} />}
          {/* Who answered it (a heart or a comment for everyone), newest first: faces, not a number. */}
          {item.responders && item.responders.length > 0 && (
            <span className="flex items-center" title={item.responders.map((person) => person.name).join(", ")}>
              <span className="sr-only">{t.time.answered(item.responders.map((person) => person.name).join(", "))}</span>
              {item.responders.map((person, i) => (
                <span key={i} className={`rounded-full ring-2 ring-paper ${i > 0 ? "-ms-1.5" : ""}`}>
                  <Avatar name={person.name} src={person.face} size={16} />
                </span>
              ))}
            </span>
          )}
        </span>
      )}
    </span>
  );

  if (item.kind === "chat" && item.thread) {
    // Up close a chat moment reads right here (its first messages); the title and the line below open it.
    return (
      <div data-tid={item.id} data-anchor={`t-${item.id}`} data-media style={vt} className="rounded-[var(--radius)] bg-card p-5 ring-1 ring-line">
        {item.title && (
          <button type="button" onClick={open} className="mb-3 block text-start text-lg font-semibold leading-snug tracking-tight hover:underline">
            <span dir="auto">{item.title}</span>
          </button>
        )}
        <ChatThread lang={lang} thread={item.thread} limit={6} total={item.threadTotal} size="sm" faces={chatFaces} />
        {item.chat && <p className="mt-3 text-xs text-soft"><bdi>{chatLine({ ...item.chat, speaker: null }, t.voiceReview.sentBy)}</bdi></p>}
        <button type="button" onClick={open} aria-label={t.time.open} className="block w-full text-start">
          {meta}
        </button>
      </div>
    );
  }

  if (item.kind === "audio") {
    // Up close a recording plays right here; its title and the line below open it.
    return (
      <div data-tid={item.id} data-anchor={`t-${item.id}`} data-media style={vt} className="rounded-[var(--radius)] bg-card p-5 ring-1 ring-line">
        {voiceTag && <span className="mb-3 inline-block rounded-full bg-glow-soft px-2.5 py-0.5 text-xs font-semibold text-[#8a4b00] dark:text-glow">{voiceTag}</span>}
        {item.title && (
          <button type="button" onClick={open} className="mb-3 block text-start text-lg font-semibold leading-snug tracking-tight hover:underline">
            <span dir="auto">{item.title}</span>
          </button>
        )}
        {item.audio && <AudioPlayer src={item.audio} peaks={item.peaks} duration={item.duration} own={item.ownVoice} soft={item.ownVoice} labels={audioLabels(t)} />}
        {item.text && (
          <p dir="auto" className="words mt-3 line-clamp-4 text-[14.5px] leading-snug text-ink/85">
            {item.text}
          </p>
        )}
        <button type="button" onClick={open} aria-label={t.time.open} className="block w-full text-start">
          {meta}
        </button>
      </div>
    );
  }

  if (item.kind === "story" || item.kind === "note") {
    // On paper, as on the wall: a note in its colour, a story (a letter) with the site's warm quote
    // mark, wide. Its first lines, the last fading out when there is more; who wrote it and when;
    // "Read on" opens it (a story with all its words at once).
    const story = item.kind === "story";
    const long = longerThan(item.text, 6, story ? 64 : 40);
    const written = item.createdAt ? new Date(item.createdAt) : null;
    return (
      <button
        type="button"
        data-tid={item.id}
        data-anchor={`t-${item.id}`}
        data-media
        onClick={open}
        style={vt}
        className={`block w-full rounded-[var(--radius)] p-5 text-start transition-shadow hover:shadow-[var(--shadow-lift)] md:p-7 ${story ? "story-paper md:col-span-2" : `note-${item.tone ?? 0}`}`}
      >
        <span aria-hidden="true" className="note-mark">
          ”
        </span>
        {item.title && (
          <span dir="auto" className="mt-1.5 block text-xl font-semibold leading-snug tracking-tight md:text-[22px]">
            {item.title}
          </span>
        )}
        <span dir="auto" className={`words mt-2.5 line-clamp-6 text-[15.5px] leading-[1.7] text-ink/85 ${long ? "fade-end" : ""}`}>
          {item.text}
        </span>
        <span className="mt-4 flex items-center gap-2.5 border-t border-[var(--note-edge)] pt-3.5 text-xs text-soft">
          {item.author && <Avatar name={item.author.name} src={item.author.face} size={26} />}
          <span className="flex min-w-0 flex-wrap items-baseline gap-x-2">
            {item.author && <bdi className="truncate text-[13px] font-semibold text-ink/85">{item.author.name}</bdi>}
            {written && <span>{t.common.writtenIn(new Intl.DateTimeFormat(LOCALES[lang], { timeZone: SITE_TIME_ZONE, month: "long", year: "numeric" }).format(written))}</span>}
          </span>
          {(item.hearted || item.comments > 0) && (
            <span className="inline-flex shrink-0 items-center gap-1.5">
              {item.hearted && <HeartIcon size={13} filled className="text-glow" />}
              {item.comments > 0 && <CommentIcon size={13} />}
              {item.responders && item.responders.length > 0 && (
                <span className="flex items-center" title={item.responders.map((person) => person.name).join(", ")}>
                  <span className="sr-only">{t.time.answered(item.responders.map((person) => person.name).join(", "))}</span>
                  {item.responders.map((person, i) => (
                    <span key={i} className={`rounded-full ring-2 ring-[var(--note-paper)] ${i > 0 ? "-ms-1.5" : ""}`}>
                      <Avatar name={person.name} src={person.face} size={16} />
                    </span>
                  ))}
                </span>
              )}
            </span>
          )}
          {long && (
            <span className="ms-auto shrink-0 text-[13px] font-semibold text-[#8a4b00] dark:text-glow">
              {t.time.readOn} {lang === "he" ? "←" : "→"}
            </span>
          )}
        </span>
      </button>
    );
  }

  return (
    <button type="button" data-tid={item.id} onClick={open} className="group block w-full text-start">
      <span data-anchor={`t-${item.id}`} data-media style={{ ...vt, aspectRatio: String(item.ratio) }} className="relative block overflow-hidden rounded-[var(--radius)] bg-print">
        {item.thumb && (
          // eslint-disable-next-line @next/next/no-img-element
          <img src={item.thumb} alt="" loading="lazy" decoding="async" className="h-full w-full object-cover transition-transform duration-500 group-hover:scale-[1.02]" />
        )}
        {item.kind === "photo" && <HoverLive clip={item.clip} />}
        {item.kind === "video" && (
          <span className="absolute inset-0 m-auto grid h-12 w-12 place-items-center rounded-full bg-black/50 text-white backdrop-blur-md">
            <PlayIcon size={20} />
          </span>
        )}
        {item.author && (
          <span className="absolute bottom-2 start-2" title={item.author.name}>
            <Avatar name={item.author.name} src={item.author.face} size={24} className="ring-2 ring-white/80" />
          </span>
        )}
      </span>
      {(item.title || item.text) && (
        <span dir="auto" className="words mt-2.5 line-clamp-3 block text-[14.5px] leading-snug text-ink/90">
          {item.title && <span className="font-semibold">{item.title}{item.text ? " · " : ""}</span>}
          {item.text}
        </span>
      )}
      {meta}
    </button>
  );
}

/** The memory before or after the open one, just outside the screen, so a swipe shows it coming in. */
function Peek({ item, side }: { item: TimeItem; side: 1 | -1 }) {
  const picture = item.kind === "photo" || item.kind === "video" ? item.full : null;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 flex items-center justify-center"
      style={{ transform: `translateX(calc(${side * 100}% + ${side * 24}px))` }}
    >
      {picture ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={picture} alt="" draggable={false} style={{ aspectRatio: String(item.ratio) }} className="max-h-full max-w-full rounded-[14px] object-contain" />
      ) : (
        <div className="story-paper w-full max-w-xl rounded-[22px] p-7 text-ink">
          <QuoteIcon size={24} className="note-accent mb-4" />
          {item.title && <p dir="auto" className="mb-3 text-2xl font-semibold leading-snug tracking-tight">{item.title}</p>}
          {item.text && <p dir="auto" className="words line-clamp-6 text-lg leading-relaxed">{item.text}</p>}
        </div>
      )}
    </div>
  );
}

/** What is said in a recording: in the reader's language when a translation is kept, its original a tap away. */
function Spoken({ original, translated, lang, t }: { original: string; translated: string | null; lang: Lang; t: Messages }) {
  const [showOriginal, setShowOriginal] = useState(false);
  const text = translated && !showOriginal ? translated : original;
  return (
    <div className="mt-4">
      <p className="text-[11px] font-semibold tracking-[0.08em] text-soft uppercase">{t.transcript.title}</p>
      <p dir="auto" lang={text === translated ? lang : undefined} className="words mt-1.5 text-[15px] leading-relaxed italic">
        „{text}“
      </p>
      {translated && (
        <button type="button" onClick={() => setShowOriginal((was) => !was)} className="mt-1 text-xs font-medium text-soft underline-offset-2 hover:text-ink hover:underline">
          {showOriginal ? t.translate.button : t.translate.original}
        </button>
      )}
    </div>
  );
}

/** One memory over the canvas: the photo (or the words) large, and everything known about it. */
function Sheet({
  item,
  index,
  total,
  age,
  lang,
  t,
  rtl,
  prev,
  next,
  viewer,
  onClose,
  onMove,
}: {
  item: TimeItem;
  index: number;
  total: number;
  age: number | null;
  lang: Lang;
  t: Messages;
  rtl: boolean;
  /** The memories before and after it in time, shown beside it while a finger moves it. */
  prev: TimeItem | null;
  next: TimeItem | null;
  viewer: { id: string; name: string };
  onClose: () => void;
  onMove: (dir: 1 | -1) => void;
}) {
  // Moving between memories as in a phone's photos: the memory follows the finger, the next one
  // comes in beside it, and on letting go it settles (or springs back), without a fade.
  const slideRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; t: number; id: number; on: boolean; dx: number } | null>(null);
  const sliding = useRef(false);
  const GAP = 24;
  const shift = (px: number, ms = 0) => {
    const el = slideRef.current;
    if (!el) return;
    el.style.transition = ms ? `transform ${ms}ms cubic-bezier(.2,.8,.2,1)` : "none";
    el.style.transform = px ? `translate3d(${px}px,0,0)` : "";
  };
  // A new memory stands in the middle at once, before it is painted: no jump.
  useLayoutEffect(() => {
    shift(0);
    sliding.current = false;
  }, [item.id]);
  const beside = (dir: 1 | -1) => (dir === 1 ? next : prev);
  // Later in time lies to the right (in Hebrew, to the left): it comes in from that side.
  const physical = (dir: 1 | -1) => ((dir === 1) !== rtl ? -1 : 1);
  const settle = (dir: 1 | -1, ms: number) => {
    const width = slideRef.current?.offsetWidth ?? 0;
    if (!beside(dir) || sliding.current) return;
    if (!width || reducedMotion()) return onMove(dir);
    sliding.current = true;
    shift(physical(dir) * (width + GAP), ms);
    window.setTimeout(() => onMove(dir), ms);
  };
  const slide = (dir: 1 | -1) => settle(dir, 300);
  const swipeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.pointerType === "mouse" && e.button !== 0) || sliding.current) return;
    drag.current = { x: e.clientX, y: e.clientY, t: performance.now(), id: e.pointerId, on: false, dx: 0 };
  };
  const swipeMove = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    if (!d || e.pointerId !== d.id) return;
    const dx = e.clientX - d.x;
    const dy = e.clientY - d.y;
    if (!d.on) {
      if (Math.abs(dy) > 10 && Math.abs(dy) > Math.abs(dx)) return void (drag.current = null);
      if (Math.abs(dx) < 8 || Math.abs(dx) < Math.abs(dy) * 1.2) return;
      d.on = true;
      try {
        e.currentTarget.setPointerCapture(e.pointerId);
      } catch {
        // Not a pointer the browser still tracks: it moves without holding it.
      }
    }
    const dir: 1 | -1 = dx < 0 !== rtl ? 1 : -1;
    // At the first or last memory it gives a little, and springs back.
    d.dx = beside(dir) ? dx : dx * 0.3;
    shift(d.dx);
  };
  const swipeEnd = (e: React.PointerEvent<HTMLDivElement>) => {
    const d = drag.current;
    drag.current = null;
    if (!d || !d.on || e.pointerId !== d.id) return;
    const width = slideRef.current?.offsetWidth ?? 1;
    const speed = Math.abs(d.dx) / Math.max(1, performance.now() - d.t);
    const dir: 1 | -1 = d.dx < 0 !== rtl ? 1 : -1;
    if (beside(dir) && (Math.abs(d.dx) > width * 0.2 || speed > 0.45)) settle(dir, 240);
    else shift(0, 240);
  };
  const date = formatDate(item, lang);
  const story = item.kind === "story";
  const person = useContext(PersonName);
  const sheetFaces = useChatFaces(item);
  const closeRef = useRef<HTMLButtonElement>(null);
  const sheetRef = useRef<HTMLDivElement>(null);
  useEffect(() => closeRef.current?.focus({ preventScroll: true }), []);
  // A photo or a video takes most of a phone's screen, the words starting just below it: the whole
  // sheet scrolls up to read them. Each memory starts at its photo.
  const visual = !story && !(item.kind === "chat" && item.thread) && !(item.kind === "audio" && item.audio) && !!(item.video || item.full);
  useEffect(() => {
    // In braces: newer browsers return a promise from scrollTo, and an effect may return only a clean-up.
    sheetRef.current?.scrollTo({ top: 0 });
  }, [item.id]);

  return (
    <div
      ref={sheetRef}
      role="dialog"
      aria-modal="true"
      aria-label={item.title ?? date ?? t.time.open}
      className={`fixed inset-0 z-50 flex flex-col bg-[#0b0b0c] md:flex-row ${visual ? "overflow-y-auto overscroll-contain md:overflow-hidden" : ""}`}
    >
      <div
        className={`relative flex items-center justify-center overflow-hidden px-3 pb-3 pt-16 md:h-auto md:min-h-0 md:flex-1 md:px-16 md:py-10 ${visual ? "h-[calc(100dvh-7rem)] shrink-0" : "min-h-0 flex-1"}`}
        style={{ touchAction: "pan-y" }}
        onDragStart={(e) => e.preventDefault()}
        onPointerDown={swipeStart}
        onPointerMove={swipeMove}
        onPointerUp={swipeEnd}
        onPointerCancel={swipeEnd}
      >
        {/* The memory and, just outside the screen, the ones before and after it: a finger moves them together. */}
        <div ref={slideRef} className="relative flex h-full w-full items-center justify-center">
        {prev && <Peek item={prev} side={rtl ? 1 : -1} />}
        {next && <Peek item={next} side={rtl ? -1 : 1} />}
        {story ? (
          <div key={item.id} style={{ viewTransitionName: "open-media" }} className={`story-paper max-h-full w-full max-w-xl overflow-y-auto rounded-[22px] p-7 text-ink md:p-10`}>
            <QuoteIcon size={24} className="note-accent mb-4" />
            {item.title && <h2 dir="auto" className="mb-3 text-2xl font-semibold leading-snug tracking-tight">{item.title}</h2>}
            <p dir="auto" className="words text-lg leading-relaxed">{item.text}</p>
          </div>
        ) : item.kind === "chat" && item.thread ? (
          <div
            key={item.id}
            style={{ viewTransitionName: "open-media" }}
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            className={`max-h-full w-full max-w-xl overflow-y-auto rounded-[22px] bg-card p-4 text-ink md:p-6`}
          >
            <ChatThread lang={lang} thread={item.thread} faces={sheetFaces} />
          </div>
        ) : item.kind === "audio" && item.audio ? (
          // A swipe on the recording moves through it, not to the next memory.
          <div
            key={item.id}
            style={{ viewTransitionName: "open-media" }}
            onPointerDown={(e) => e.stopPropagation()}
            onPointerUp={(e) => e.stopPropagation()}
            className={`w-full max-w-xl rounded-[22px] bg-white/[0.07] p-6 text-white ring-1 ring-white/10 md:p-8`}
          >
            {item.ownVoice && (
              <div className="mb-6">
                <span className="inline-block rounded-full bg-glow px-2.5 py-0.5 text-xs font-semibold text-glow-ink">{t.voice.tag(person)}</span>
                <p className="mt-3 text-sm text-white/70">
                  {t.voice.gentleTitle(person)} {t.voice.gentleBody}
                </p>
              </div>
            )}
            <AudioPlayer src={item.audio} peaks={item.peaks} duration={item.duration} own={item.ownVoice} size="lg" tone="dark" soft={item.ownVoice} labels={audioLabels(t)} />
          </div>
        ) : item.video ? (
          <div key={item.id} className={`relative flex h-full w-full items-center justify-center`}>
            <video
              controls
              playsInline
              preload="metadata"
              poster={item.full ?? undefined}
              src={item.video}
              style={{ viewTransitionName: "open-media", aspectRatio: String(item.ratio) }}
              className="max-h-full max-w-full rounded-[14px] bg-black object-contain"
            />
          </div>
        ) : item.full ? (
          <div key={item.id} className={`relative flex h-full w-full items-center justify-center`}>
            {item.kind === "photo" ? (
              // A tap shows it full screen, to zoom and download (components/PhotoViewer.tsx).
              <OpenablePhoto
                src={item.full}
                clip={item.clip}
                alt={item.title ?? item.text.slice(0, 120)}
                liveLabel={t.memory.playLive}
                openLabel={t.memory.openOriginal}
                style={{ viewTransitionName: "open-media", aspectRatio: String(item.ratio) }}
                className="max-h-full max-w-full rounded-[14px] object-contain"
                badgeClassName="end-3 top-3 md:end-5 md:top-5"
                openClassName="flex h-full w-full items-center justify-center"
                downloadName={downloadName({ ...item, id: item.memoryId, fullPath: item.full })}
                labels={{
                  title: t.memory.viewer,
                  close: t.common.close,
                  zoomIn: t.memory.zoomIn,
                  zoomOut: t.memory.zoomOut,
                  more: t.memory.more,
                  download: t.memory.download,
                  save: t.memory.savePhoto,
                }}
              />
            ) : (
              <LivePhoto
                src={item.full}
                clip={item.clip}
                alt={item.title ?? item.text.slice(0, 120)}
                label={t.memory.playLive}
                style={{ viewTransitionName: "open-media", aspectRatio: String(item.ratio) }}
                className="max-h-full max-w-full rounded-[14px] object-contain"
                badgeClassName="end-3 top-3 md:end-5 md:top-5"
              />
            )}
            {item.kind === "video" && (
              <Link
                href={`/m/${item.memoryId}`}
                aria-label={t.time.play}
                className="absolute inset-0 m-auto grid h-16 w-16 place-items-center rounded-full bg-black/55 text-white backdrop-blur-md hover:bg-black/70"
              >
                <PlayIcon size={26} />
              </Link>
            )}
          </div>
        ) : (
          <Link href={`/m/${item.memoryId}`} aria-label={t.time.play} className="grid h-20 w-20 place-items-center rounded-full bg-white/10 text-white">
            <PlayIcon size={28} />
          </Link>
        )}
        </div>

        <button
          ref={closeRef}
          type="button"
          onClick={onClose}
          aria-label={t.common.close}
          // While the words scroll up over the photo, × stays where it is, dark enough to show on a light photo.
          className={`${visual ? "fixed bg-black/45 ring-1 ring-white/15 md:bg-white/12 md:ring-0" : "absolute bg-white/12"} start-3 top-3 z-10 grid h-11 w-11 place-items-center rounded-full text-2xl leading-none text-white backdrop-blur-md hover:bg-white/20 md:absolute md:start-5 md:top-5`}
        >
          ×
        </button>
        <span className="absolute left-1/2 top-6 -translate-x-1/2 text-xs font-medium tabular-nums text-white/55" dir="ltr">
          {index + 1} / {total}
        </span>
        <button
          type="button"
          onClick={() => slide(-1)}
          disabled={index === 0}
          aria-label={t.time.prev}
          className="absolute start-4 top-1/2 hidden h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-0 md:grid"
        >
          <ChevronIcon dir="back" size={20} />
        </button>
        <button
          type="button"
          onClick={() => slide(1)}
          disabled={index === total - 1}
          aria-label={t.time.next}
          className="absolute end-4 top-1/2 hidden h-11 w-11 -translate-y-1/2 place-items-center rounded-full bg-white/10 text-white hover:bg-white/20 disabled:opacity-0 md:grid"
        >
          <ChevronIcon size={20} />
        </button>
      </div>

      <aside
        className={`shrink-0 rounded-t-[24px] bg-card px-5 pb-8 pt-5 text-ink md:max-h-none md:w-[400px] md:overflow-y-auto md:rounded-none md:px-8 md:pt-10 ${visual ? "min-h-28" : "max-h-[46dvh] overflow-y-auto"}`}
      >
        {/* On a phone: a handle, as on a sheet that can be pulled up. */}
        {visual && <div aria-hidden="true" className="mx-auto -mt-2 mb-3 h-1 w-9 rounded-full bg-line md:hidden" />}
        <p className="text-sm font-medium text-soft">{[date, age !== null ? t.timeline.age(age) : null].filter(Boolean).join(" · ")}</p>
        {item.chat && (
          <p className="mt-1 text-xs text-soft">
            <bdi>{chatLine(item.chat, t.voiceReview.sentBy)}</bdi>
          </p>
        )}
        {!story && item.title && <h2 dir="auto" className="mt-1.5 text-2xl font-semibold leading-snug tracking-tight">{item.title}</h2>}
        {!story && item.text && <p dir="auto" className="words mt-3 text-[15.5px] leading-relaxed text-ink/90">{item.text}</p>}
        {item.transcript && <Spoken key={item.id} original={item.transcript} translated={item.transcriptTr} lang={lang} t={t} />}
        {item.people.length > 0 && (
          <div className="mt-5 flex flex-wrap gap-1.5">
            {item.people.map((person) => (
              <Link key={person.id} href={`/people/${person.id}`} className="rounded-full bg-raised px-3 py-1.5 text-sm font-medium hover:bg-line">
                <bdi>{person.name}</bdi>
              </Link>
            ))}
          </div>
        )}
        {item.place && (
          <a href={item.place.maps} target="_blank" rel="noopener noreferrer" className="mt-4 flex items-start gap-2 text-sm">
            <PlaceIcon size={16} className="mt-0.5 shrink-0 text-soft" />
            <span className="min-w-0">
              <span className="flex flex-wrap items-baseline gap-x-2">
                <bdi className="font-medium">{item.place.name}</bdi>
                <span className="text-soft underline underline-offset-2">{t.time.maps}</span>
              </span>
              {item.place.exact && <bdi className="block text-xs text-soft">{item.place.exact}</bdi>}
            </span>
          </a>
        )}
        {item.author && (
          <div className="mt-4 flex items-center gap-2.5 text-sm text-soft">
            <Avatar name={item.author.name} src={item.author.face} size={28} />
            <span>{t.time.by(item.author.name)}</span>
          </div>
        )}
        <div className="mt-5 flex flex-wrap items-center gap-x-5 gap-y-3">
          {item.sim ? null : (
            <HeartButton key={item.memoryId} memoryId={item.memoryId} viewer={viewer} hearts={item.hearts} labels={{ heart: t.memory.heart, remove: t.memory.removeHeart }} />
          )}
          <Link href={`/m/${item.memoryId}`} className="inline-flex items-center gap-1.5 text-sm text-soft hover:text-ink">
            <CommentIcon size={16} />
            {item.comments}
          </Link>
        </div>
        <Link href={`/m/${item.memoryId}`} className="btn-primary mt-6 inline-flex rounded-full px-5 py-2.5 text-[15px] font-medium">
          {t.time.open}
        </Link>
        {item.sim && <p className="mt-3 text-xs text-faint">{t.time.simNote}</p>}
      </aside>
    </div>
  );
}
