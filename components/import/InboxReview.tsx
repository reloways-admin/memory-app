"use client";

import Link from "next/link";
import { useRouter } from "next/navigation";
import { useCallback, useEffect, useMemo, useRef, useState, useTransition } from "react";
import {
  chooseInbox,
  dateInbox,
  discardInbox,
  holdInbox,
  markOld,
  notReprint,
  moveToInsideYear,
  placeInbox,
  placeNextInbox,
  publishInbox,
  sortNextInbox,
  spotNextInbox,
  wordsInbox,
} from "@/app/import-actions";
import { SpotPicker, type SpotChoice } from "@/components/SpotPicker";
import { spotLabel, type Spot } from "@/lib/geo-shape";
import { formatDate, parseDate, type Lang } from "@/lib/dates";
import { DateField, type DateState } from "@/components/DateField";
import { MESSAGES } from "@/lib/i18n/messages";
import { ReviewViewer } from "./ReviewViewer";
import { decide } from "@/lib/import/decide";
import { importSteps, StepsCard, type StepKey } from "./Steps";
import { TripsSection, type TripSuggestion } from "./TripsSection";
import { HolidaysSection, type HolidayPick } from "./HolidaysSection";
import { Near } from "@/components/Near";
import type { HolidaySuggestion } from "@/lib/holiday-data";
import type { HolidaySet } from "@/lib/holidays";
import { useReviewTranslation, Wants } from "./ReviewTranslation";

type View = "days" | "similar" | "chosen" | "left" | "videos";

/** How many photos are drawn at once when the list opens; the rest as they come near the screen. */
const AT_ONCE = 16;

/** The space a photo's card takes before it is drawn (components/Near.tsx). */
function cardGhost() {
  return (
    <div aria-hidden="true" className="rounded-[18px] bg-card p-2 ring-1 ring-line">
      <div className="aspect-square bg-line/25" />
      <div className="h-[127px] sm:h-[94px]" />
    </div>
  );
}

export type InboxItem = {
  id: string;
  thumb: string;
  date: string | null;
  approx: boolean;
  dateSource: "camera" | "name" | "chat" | "ai" | "person" | null;
  /** A photo of a photo (the AI's view): it keeps the camera's day. */
  reprint: boolean;
  cameraDay: string | null;
  /** The AI's other year for the picture inside it: asked about under "look first". */
  insideYear: number | null;
  /** Came with a Live Photo's moving seconds. */
  clip: boolean;
  /** A video of its own: its length in seconds (its frame is the picture shown). */
  video: number | null;
  /** For the large view: the photo itself, a Live Photo's clip, a video. */
  full: string;
  clipUrl: string | null;
  videoUrl: string | null;
  /** Near-identical photos (lib/import/similar.ts): the group (its best one's id), whether this is the best, how many. */
  group: string | null;
  best: boolean;
  groupSize: number;
  words: string;
  chatText: string | null;
  chatFrom: string | null;
  flag: "screenshot" | "document" | "blurry" | "other" | null;
  /** The AI's guess that the family may want to look first, and its few words why. */
  care: "illness" | "last_days" | "body" | "private_info" | "conflict" | "other" | null;
  careReason: string | null;
  /** Kept aside by the person: stays unpublished, at the bottom. */
  held: boolean;
  /** Whether the AI has looked at it yet (words, kind, whether to look first). */
  checked: boolean;
  /** Where it was taken (in the reader's language), and how that was found; becomes its place when published. */
  place: string | null;
  placeBasis: "location" | "seen" | "nearby" | "person" | null;
  /** The exact place: venue, address and its page on Google Maps. */
  spot: Spot | null;
  /** The person's own ✓ / ✗, kept on the server until published; null: as the AI left it. */
  chosen: boolean | null;
};

/**
 * The bringer's own list of photos waiting to be published. Photos the AI thinks the family may
 * want to look at first (illness, the last days, private papers…) come first, with its few words
 * why; then the rest by day; then what was kept aside. Marked photos start unselected, nothing is
 * published without the person, and whatever is not published stays here for later. With the AI
 * on, its look starts by itself when the list opens, and a photo it hasn't looked at yet is not
 * selected (so nothing slips through unchecked); without the AI, the list says nothing was checked.
 * Every photo's date can be changed here, one at a time or for all those chosen at once; a photo
 * of a photo says that the camera's day is only when it was photographed again.
 *
 * Sorting quickly: each card has ✓ and ✗, and a tap on the picture opens it large (ReviewViewer),
 * where Y/N or a swipe decide and move on. Near-identical photos form groups with the best one
 * suggested (⭐, the AI's quality); the rest of a group start unselected, and "Only this one" picks
 * another. Views: by day, similar groups, going in, left out, videos, each with its count.
 */
export function InboxReview({
  lang,
  items,
  unsorted,
  unplaced,
  unspotted,
  placeOptions,
  aiOn,
  geoOn,
  trips = [],
  home = "",
  holidays = [],
  holidaySets = [],
  canChooseSets = false,
  selection = false,
}: {
  lang: Lang;
  items: InboxItem[];
  unsorted: number;
  unplaced: number;
  unspotted: number;
  placeOptions: string[];
  aiOn: boolean;
  /** A map service is on (exact addresses). */
  geoOn: boolean;
  /** Days away from home among these photos, suggested as trips (app/inbox/page.tsx). */
  trips?: TripSuggestion[];
  /** Home's country, in the reader's language. */
  home?: string;
  /** Holidays and the family's own days among these photos (lib/holiday-data.ts). */
  holidays?: HolidaySuggestion[];
  holidaySets?: HolidaySet[];
  /** An admin: may choose which holidays the family keeps. */
  canChooseSets?: boolean;
  /** The selection is on: what is published goes to the personal area, not to everyone. */
  selection?: boolean;
}) {
  const t = MESSAGES[lang];
  const m = t.import;
  const router = useRouter();
  const [pending, start] = useTransition();
  const tr = useReviewTranslation();
  // On a phone the action bar is one row; the rest of its buttons open above it, like a drawer.
  const [drawer, setDrawer] = useState(false);
  // What the person chose, per photo; otherwise the default: ordinary photos the AI has looked at.
  const [choice, setChoice] = useState<Record<string, boolean>>({});
  // Each photo is ✓ (goes in), ✗ (left out), or not decided yet: the person's own choice, else as
  // the AI left it; a photo the AI hasn't looked at yet is neither, so it is never deleted unseen.
  const decisions = useMemo(() => {
    const keep = new Set<string>();
    const out = new Set<string>();
    for (const item of items) {
      const decided = decide(item, choice[item.id] ?? item.chosen, aiOn);
      if (decided === true) keep.add(item.id);
      else if (decided === false) out.add(item.id);
    }
    return { keep, out };
  }, [items, choice, aiOn]);
  const selected = decisions.keep;
  const leftSet = decisions.out;
  // Every ✓ / ✗ is saved at once, so a reload (or another device) keeps it until publishing.
  const choose = (ids: string[], on: boolean | null) => {
    setChoice((current) => {
      const next = { ...current };
      for (const id of ids) {
        if (on === null) delete next[id];
        else next[id] = on;
      }
      return next;
    });
    for (let i = 0; i < ids.length; i += 500) void chooseInbox(ids.slice(i, i + 500), on).catch(() => {});
  };
  const [words, setWords] = useState<Record<string, string>>({});
  // The words are saved as they are typed (a moment after the last key, and at once on leaving the box).
  const wordTimers = useRef(new Map<string, number>());
  const saveWords = useCallback((id: string, text: string, now = false) => {
    const timers = wordTimers.current;
    window.clearTimeout(timers.get(id));
    const send = () => {
      timers.delete(id);
      void wordsInbox(id, text).catch(() => {});
    };
    if (now) send();
    else timers.set(id, window.setTimeout(send, 600));
  }, []);
  const writeWords = useCallback(
    (id: string, text: string) => {
      setWords((current) => ({ ...current, [id]: text }));
      saveWords(id, text);
    },
    [saveWords],
  );
  // Photos that are gone (published or deleted) drop out of the choices; the rest keep theirs.
  const forget = (ids: string[]) =>
    setChoice((current) => {
      const next = { ...current };
      for (const id of ids) delete next[id];
      return next;
    });
  const [view, setView] = useState<View>("days");
  // The large view keeps the photos' ids, so what changes there (date, place, words) shows at once.
  const [viewer, setViewer] = useState<{ ids: string[]; index: number } | null>(null);
  const byId = useMemo(() => new Map(items.map((item) => [item.id, item])), [items]);
  const similar = useMemo(() => {
    const by = new Map<string, InboxItem[]>();
    for (const item of items) if (item.group) by.set(item.group, [...(by.get(item.group) ?? []), item]);
    return [...by.values()].map((list) => [...list].sort((a, b) => Number(b.best) - Number(a.best)));
  }, [items]);
  const listed = useMemo(
    () =>
      view === "similar"
        ? similar.flat()
        : view === "chosen"
          ? items.filter((item) => selected.has(item.id))
          : view === "left"
            ? items.filter((item) => leftSet.has(item.id))
            : view === "videos"
              ? items.filter((item) => item.video !== null)
              : items,
    [view, similar, items, selected, leftSet],
  );
  // About to delete every photo left out (✗), after one more yes.
  const [confirming, setConfirming] = useState<null | "left">(null);
  const leftOut = useMemo(() => items.filter((item) => leftSet.has(item.id)), [items, leftSet]);
  const [note, setNote] = useState<string | null>(null);
  const [sorting, setSorting] = useState(false);
  // The date being set: for one photo (its id) or for all those chosen ("all"), and its draft.
  const [dating, setDating] = useState<string | null>(null);
  const [draft, setDraft] = useState<DateState>({ precision: "year", value: "", approx: false });
  const dateLabels = { exact: t.edit.exact, month: t.edit.month, year: t.edit.year, around: t.edit.around, noDate: t.edit.noDate };
  const draftReady =
    draft.precision === "none" ||
    (draft.precision === "year" && /^\d{4}$/.test(draft.value)) ||
    (draft.precision === "month" && /^\d{4}-\d{2}$/.test(draft.value)) ||
    (draft.precision === "day" && /^\d{4}-\d{2}-\d{2}$/.test(draft.value));
  const openDate = (key: string, item?: InboxItem) => {
    const date = item?.date ?? "";
    setDraft({
      precision: !item ? "year" : date.length === 10 ? "day" : date.length === 7 ? "month" : date.length === 4 ? "year" : "none",
      value: date,
      approx: item?.approx ?? false,
    });
    setPlacing(null);
    setDating(key);
  };
  const saveDate = (ids: string[]) =>
    start(async () => {
      const input = { date: draft.precision === "none" ? null : draft.value, approx: draft.approx };
      for (let i = 0; i < ids.length; i += 100) await dateInbox(ids.slice(i, i + 100), input);
      setDating(null);
      router.refresh();
    });

  // The place being set: for one photo (its id) or for all those chosen ("all"), and its draft.
  const [placing, setPlacing] = useState<string | null>(null);
  const [placeDraft, setPlaceDraft] = useState("");
  const openPlace = (key: string, item?: InboxItem) => {
    setPlaceDraft(item?.place ?? "");
    setDating(null);
    setPlacing(key);
  };
  // A place chosen in the search brings its exact spot; typed words alone keep the camera's spot.
  const savePlace = (ids: string[], choice: SpotChoice | null) =>
    start(async () => {
      for (let i = 0; i < ids.length; i += 100) await placeInbox(ids.slice(i, i + 100), choice?.name?.trim() || null, choice?.spot ?? null);
      setPlacing(null);
      router.refresh();
    });

  // What the AI wants the family to look at first: its care, and a photo of a photo it would date otherwise.
  const careful = useMemo(() => items.filter((item) => (item.care || item.insideYear) && !item.held), [items]);
  const aside = useMemo(() => items.filter((item) => item.held), [items]);

  // Days, oldest first; photos without a date at the end.
  const groups = useMemo(() => {
    const byDay = new Map<string, InboxItem[]>();
    for (const item of items) {
      if (item.held || item.care || item.insideYear) continue;
      const key = item.date ?? "";
      byDay.set(key, [...(byDay.get(key) ?? []), item]);
    }
    return [...byDay.entries()].sort(([a], [b]) => (a === "" ? 1 : b === "" ? -1 : a.localeCompare(b)));
  }, [items]);
  // Where each day's photos start on the page: the first few photos are drawn at once (on the server too),
  // the rest as they come near the screen (components/Near.tsx). Thousands waiting no longer weigh on the page.
  const startOf = useMemo(() => {
    const at = new Map<string, number>();
    let count = careful.length;
    for (const [day, list] of groups) {
      at.set(day, count);
      count += list.length;
    }
    return at;
  }, [careful, groups]);

  const toggle = (ids: string[], on: boolean) => choose(ids, on);

  const publish = () =>
    start(async () => {
      const ids = [...selected];
      const changes = Object.fromEntries(ids.filter((id) => words[id] !== undefined).map((id) => [id, { words: words[id] }]));
      let count = 0;
      for (let i = 0; i < ids.length; i += 100) {
        const result = await publishInbox(ids.slice(i, i + 100), changes);
        if (result.ok) count += result.count;
      }
      setNote(m.published(count));
      forget(ids);
      router.refresh();
    });

  const hold = (ids: string[], held: boolean) =>
    start(async () => {
      for (let i = 0; i < ids.length; i += 100) await holdInbox(ids.slice(i, i + 100), held);
      // Kept aside or brought back: no choice of its own yet (kept aside: neither in nor out until
      // the person decides; brought back: as the AI left it).
      choose(ids, null);
      router.refresh();
    });

  const discard = () =>
    start(async () => {
      const ids = leftOut.map((item) => item.id);
      for (let i = 0; i < ids.length; i += 100) await discardInbox(ids.slice(i, i + 100));
      setConfirming(null);
      forget(ids);
      router.refresh();
    });

  // Once the AI has looked at every photo: the address at each camera point, then the places.
  const [spottingNow, setSpottingNow] = useState(false);
  const spotRest = useCallback(async () => {
    setSpottingNow(true);
    for (;;) {
      const result = await spotNextInbox().catch(() => ({ ok: false as const }));
      if (!result.ok || result.left === 0 || result.spotted === 0) break;
      router.refresh();
    }
    setSpottingNow(false);
    router.refresh();
  }, [router]);
  const [placingNow, setPlacingNow] = useState(false);
  const placeRest = useCallback(async () => {
    setPlacingNow(true);
    for (;;) {
      const result = await placeNextInbox().catch(() => ({ ok: false as const }));
      if (!result.ok || result.left === 0 || result.placed === 0) break;
      router.refresh();
    }
    setPlacingNow(false);
    router.refresh();
  }, [router]);

  const sortRest = useCallback(async () => {
    setSorting(true);
    let done = false;
    for (;;) {
      const result = await sortNextInbox(lang).catch(() => ({ ok: false as const }));
      if (!result.ok || result.sorted === 0) break;
      if (result.left === 0) {
        done = true;
        break;
      }
      router.refresh();
    }
    setSorting(false);
    router.refresh();
    if (done) {
      await spotRest();
      await placeRest();
    }
  }, [lang, router, spotRest, placeRest]);

  // The AI's look starts by itself when the list opens with photos it hasn't seen (an album, a folder).
  const started = useRef(false);
  const [began, setBegan] = useState(false);

  // Which step this is (components/import/Steps.tsx), how far it is, and whether it is still running.
  // While it runs, publishing and deleting wait (looking, words, dates, places and ✓ / ✗ don't: the AI
  // never overwrites what the person did). If it stopped before the end, they open, with "Continue".
  const steps = importSteps(aiOn, geoOn);
  const current: StepKey = aiOn && unsorted > 0 ? "look" : geoOn && unspotted > 0 ? "addresses" : aiOn && unplaced > 0 ? "places" : "you";
  const busy = sorting || spottingNow || placingNow;
  const working = current !== "you" && (busy || !began);
  const stopped = current !== "you" && began && !busy;
  const locked = working;
  const left = current === "look" ? unsorted : current === "addresses" ? unspotted : current === "places" ? unplaced : 0;
  const stepProgress = current === "you" ? null : { done: Math.max(0, items.length - left), all: items.length };
  // Each holiday's photos with the same ✓ / ✗ as the list (components/import/HolidaysSection.tsx).
  const holidayPick: HolidayPick = {
    photo: (id) => {
      const item = byId.get(id);
      return item ? { thumb: item.thumb, video: item.video !== null } : null;
    },
    isIn: (id) => selected.has(id),
    isOut: (id) => leftSet.has(id),
    choose: (ids, keep) => toggle(ids, keep),
    open: (ids, index) => setViewer({ ids, index }),
    viewing: viewer !== null,
  };
  // Once everything is ready, the steps fold into one line: the how-to opens only when asked for.
  const [how, setHow] = useState(false);
  const lookFirst = () => {
    setView("days");
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.setTimeout(() => document.getElementById("look-first")?.scrollIntoView({ block: "start", behavior: smooth ? "smooth" : "auto" }), 60);
  };
  const resume = () => {
    if (aiOn && unsorted > 0) void sortRest();
    else void spotRest().then(() => (aiOn ? placeRest() : undefined));
  };
  useEffect(() => {
    // Addresses need no AI; sorting and places do.
    const work = aiOn ? unsorted + unspotted + unplaced : unspotted;
    if (work === 0) return;
    const timer = window.setTimeout(() => {
      if (started.current) return;
      started.current = true;
      setBegan(true);
      if (aiOn && unsorted > 0) void sortRest();
      else void spotRest().then(() => (aiOn ? placeRest() : undefined));
    }, 200);
    return () => window.clearTimeout(timer);
  }, [aiOn, unsorted, unplaced, unspotted, sortRest, spotRest, placeRest]);

  const cards = (list: InboxItem[], first: number) => (
    <Near items={list} keyOf={(item) => item.id} size={12} first={Math.max(0, first)} render={card} ghost={cardGhost} />
  );

  const card = (item: InboxItem) => {
    const on = selected.has(item.id);
    const out = leftSet.has(item.id);
    return (
      <article key={item.id} className={`rounded-[18px] bg-card p-2 ring-1 transition ${on ? "ring-ink/70" : "ring-line"}`}>
        <div className={`relative transition-opacity ${on ? "" : "opacity-60"}`}>
        <button
          type="button"
          onClick={() => {
            const list = view === "days" ? items : listed;
            setViewer({ ids: list.map((other) => other.id), index: Math.max(0, list.findIndex((other) => other.id === item.id)) });
          }}
          aria-label={m.viewLarge}
          className="print relative block w-full cursor-zoom-in"
        >
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img src={item.thumb} alt="" loading="lazy" className="aspect-square w-full object-cover" />
          {(item.care || item.flag || item.reprint) && (
            <span className={`absolute start-2 top-2 rounded-full px-2 py-0.5 text-[11px] font-semibold ${item.care ? "bg-glow text-glow-ink" : "bg-paper/90"}`}>
              {item.care ? m.care[item.care] : item.flag ? m.flags[item.flag] : m.reprint}
            </span>
          )}
          {item.video !== null && (
            <span className="absolute bottom-2 start-2 inline-flex items-center gap-1 rounded-full bg-black/55 px-2 py-0.5 text-[11px] font-semibold tabular-nums text-white backdrop-blur-md" dir="ltr">
              <svg width="9" height="9" viewBox="0 0 24 24" fill="currentColor" aria-hidden="true">
                <path d="M7 4.5v15l13-7.5z" />
              </svg>
              {`${Math.floor(Math.round(item.video) / 60)}:${String(Math.round(item.video) % 60).padStart(2, "0")}`}
            </span>
          )}
          {item.clip && (
            <span className="absolute bottom-2 start-2 rounded-full bg-black/45 px-2 py-0.5 text-[10px] font-semibold tracking-wider text-white backdrop-blur-md">
              LIVE
            </span>
          )}
          {item.best && (
            <span className="absolute bottom-2 end-2 rounded-full bg-[#f2c94c] px-2 py-0.5 text-[11px] font-bold text-[#1c1c1a]">⭐ {m.best}</span>
          )}
          {aiOn && !item.checked && !item.care && !item.flag && !item.reprint && (
            <span className="absolute start-2 top-2 rounded-full bg-paper/90 px-2 py-0.5 text-[11px] font-semibold text-soft">{m.checking}</span>
          )}
        </button>
        {/* The circle is the photo's checkbox: a tap marks it or takes the mark away. */}
        <button
          type="button"
          role="checkbox"
          aria-checked={on}
          aria-label={m.mark}
          title={m.mark}
          onClick={() => toggle([item.id], !on)}
          className="absolute end-1 top-1 z-10 grid h-9 w-9 place-items-center rounded-full"
        >
          <span className={`flex h-6 w-6 items-center justify-center rounded-full shadow-sm ${on ? "bg-ink text-paper" : "bg-paper/90 ring-2 ring-white/90"}`}>
            {on && (
              <svg width="13" height="13" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="3.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
                <path d="M5 12.5l4.5 4.5L19 7.5" />
              </svg>
            )}
          </span>
        </button>
        </div>
        <div className="grid grid-cols-2 gap-1.5 px-0.5 pt-2">
          <button
            type="button"
            onClick={() => toggle([item.id], false)}
            aria-pressed={out}
            aria-label={m.leave}
            className={`rounded-lg py-1.5 text-sm font-bold ${out ? "bg-red-600 text-white" : "bg-raised text-soft hover:text-ink"}`}
          >
            ✗
          </button>
          <button
            type="button"
            onClick={() => toggle([item.id], true)}
            aria-pressed={on}
            aria-label={m.keep}
            className={`rounded-lg py-1.5 text-sm font-bold ${on ? "bg-emerald-600 text-white" : "bg-raised text-soft hover:text-ink"}`}
          >
            ✓
          </button>
        </div>
        {view === "similar" && item.group && (
          <button
            type="button"
            onClick={() => {
              const others = items.filter((other) => other.group === item.group && other.id !== item.id).map((other) => other.id);
              choose(others, false);
              choose([item.id], true);
            }}
            className="mt-1.5 w-full rounded-lg py-1.5 text-xs font-semibold text-ink ring-1 ring-line hover:bg-raised"
          >
            {m.onlyThis}
          </button>
        )}
        <div className="px-1 pt-2">
          <Wants refs={[{ kind: "inbox.care", id: item.id, text: item.care ? item.careReason : null }, { kind: "inbox.words", id: item.id, text: item.words }]} />
          {item.care && item.careReason && (
            <p dir="auto" className="mb-1 text-[12px] font-medium leading-snug text-ink/80">
              {tr.text("inbox.care", item.id, item.careReason)}
            </p>
          )}
          {dating === item.id ? (
            <div className="space-y-2 rounded-xl bg-raised/70 p-2">
              <DateField state={draft} onChange={setDraft} labels={dateLabels} compact />
              <div className="flex items-center gap-3">
                <button
                  type="button"
                  disabled={pending || !draftReady}
                  onClick={() => saveDate([item.id])}
                  className="btn-primary rounded-full px-4 py-1.5 text-xs font-medium disabled:opacity-40"
                >
                  {m.applyDate}
                </button>
                <button type="button" onClick={() => setDating(null)} className="text-xs text-soft hover:text-ink">
                  {m.cancel}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => openDate(item.id, item)}
              aria-label={m.changeDate}
              title={m.changeDate}
              className="group flex w-full items-center gap-1.5 rounded-lg px-1 py-0.5 text-start text-[12px] text-soft hover:bg-raised hover:text-ink"
            >
              <span className="min-w-0 truncate">
                {[
                  item.date ? formatDate(parseDate(item.date, item.approx), lang) : m.noDate,
                  item.dateSource && item.dateSource !== "camera" && item.dateSource !== "person" ? m.dateFrom[item.dateSource] : null,
                  item.chatFrom,
                ]
                  .filter(Boolean)
                  .join(" · ")}
              </span>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="ms-auto shrink-0 opacity-60 group-hover:opacity-100">
                <path d="M4 20h4L19 9l-4-4L4 16v4z" />
              </svg>
            </button>
          )}
          {placing === item.id ? (
            <div className="mt-1 space-y-2 rounded-xl bg-raised/70 p-2">
              <SpotPicker lang={lang} known={placeOptions} initial={placeDraft} autoFocus onPick={(choice) => savePlace([item.id], choice)} onCancel={() => setPlacing(null)} />
              <div className="flex flex-wrap items-center gap-3">
                {(item.place || item.spot) && (
                  <button type="button" disabled={pending} onClick={() => savePlace([item.id], null)} className="text-xs text-soft hover:text-ink">
                    {m.noPlace}
                  </button>
                )}
                <button type="button" onClick={() => setPlacing(null)} className="text-xs text-soft hover:text-ink">
                  {m.cancel}
                </button>
              </div>
            </div>
          ) : (
            <button
              type="button"
              onClick={() => openPlace(item.id, item)}
              aria-label={m.changePlace}
              title={m.changePlace}
              className="group flex w-full items-center gap-1.5 rounded-lg px-1 py-0.5 text-start text-[12px] text-soft hover:bg-raised hover:text-ink"
            >
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="shrink-0">
                <path d="M12 21s-6.5-5.6-6.5-11a6.5 6.5 0 0 1 13 0c0 5.4-6.5 11-6.5 11z" />
                <circle cx="12" cy="10" r="2.3" />
              </svg>
              <span className={`min-w-0 truncate ${item.place ? "text-ink/80" : ""}`}>
                {item.place ? <bdi>{item.place}</bdi> : m.noPlace}
                {item.place && (item.placeBasis === "seen" || item.placeBasis === "nearby") ? ` · ${m.placeBy[item.placeBasis]}` : ""}
              </span>
              <svg width="12" height="12" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="ms-auto shrink-0 opacity-60 group-hover:opacity-100">
                <path d="M4 20h4L19 9l-4-4L4 16v4z" />
              </svg>
            </button>
          )}
          {item.spot && placing !== item.id && (
            <a
              href={item.spot.url}
              target="_blank"
              rel="noopener noreferrer"
              title={m.openSpot}
              className="mt-0.5 flex items-start gap-1 px-1 text-[11px] leading-snug text-soft underline decoration-line underline-offset-2 hover:text-ink"
            >
              <bdi className="min-w-0 break-words">{spotLabel(item.spot)}</bdi>
              <svg width="10" height="10" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2.2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true" className="mt-0.5 shrink-0">
                <path d="M14 4h6v6M20 4l-9 9M18 14v5a1 1 0 0 1-1 1H5a1 1 0 0 1-1-1V7a1 1 0 0 1 1-1h5" />
              </svg>
            </a>
          )}
          {item.reprint && (
            <p className="mt-1 px-1 text-[11px] leading-snug text-soft">
              {m.reprintNote(item.cameraDay ? formatDate(parseDate(item.cameraDay), lang) : null, item.dateSource === "camera")}{" "}
              {item.insideYear && (
                <>
                  {m.insideYear(item.insideYear)}{" "}
                  <button
                    type="button"
                    disabled={pending}
                    onClick={() =>
                      start(async () => {
                        await moveToInsideYear(item.id);
                        router.refresh();
                      })
                    }
                    className="font-semibold text-ink underline decoration-line underline-offset-2"
                  >
                    {m.useInsideYear(item.insideYear)}
                  </button>{" "}
                  ·{" "}
                </>
              )}
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    await notReprint(item.id);
                    router.refresh();
                  })
                }
                className="underline decoration-line underline-offset-2 hover:text-ink"
              >
                {m.notReprint}
              </button>
            </p>
          )}
          {/* An old photo the AI didn't see (scanned, cropped, cleaned up): marked by hand, so the family can be asked its year. */}
          {!item.reprint && item.video === null && (
            <p className="mt-1 px-1 text-[11px] leading-snug text-soft">
              <button
                type="button"
                disabled={pending}
                onClick={() =>
                  start(async () => {
                    await markOld([item.id]);
                    router.refresh();
                  })
                }
                className="underline decoration-line underline-offset-2 hover:text-ink"
              >
                {m.markOld}
              </button>
            </p>
          )}
          <textarea
            dir="auto"
            rows={2}
            value={words[item.id] ?? item.words}
            onChange={(event) => writeWords(item.id, event.target.value)}
            onBlur={(event) => saveWords(item.id, event.target.value, true)}
            placeholder={m.wordsPlaceholder}
            maxLength={4000}
            className="mt-1.5 w-full resize-none rounded-lg bg-transparent px-1 py-1 text-sm outline-none placeholder:text-faint focus:bg-raised"
          />
          {/* The AI's words in the reader's language, under the words themselves (which stay as they will be kept). */}
          {(words[item.id] ?? item.words) === item.words && tr.shown("inbox.words", item.id, item.words) && (
            <p dir="auto" className="px-1 text-[12px] leading-snug text-soft">
              {tr.text("inbox.words", item.id, item.words)}
            </p>
          )}
        </div>
      </article>
    );
  };

  if (items.length === 0) {
    return (
      <div className="mt-10 rounded-[24px] bg-card p-10 text-center ring-1 ring-line">
        {note && <p className="mb-3 font-medium">{note}</p>}
        <p className="text-soft">{m.empty}</p>
        <Link href="/import" className="btn-primary mt-6 inline-block rounded-full px-6 py-3 font-medium">
          {m.title}
        </Link>
      </div>
    );
  }

  return (
    <div className="pb-24">
      <div className="mt-6">
        {current === "you" ? (
          <section className="rounded-[20px] bg-card px-5 py-3.5 shadow-[var(--shadow)] ring-1 ring-line">
            <div className="flex flex-wrap items-center gap-x-5 gap-y-2">
              <p className="flex items-center gap-2.5 font-semibold">
                <span className="flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-glow text-[11px] text-glow-ink" aria-hidden="true">
                  ✓
                </span>
                {m.steps.ready}
              </p>
              {careful.length > 0 && (
                <button type="button" onClick={lookFirst} className="text-sm font-medium underline decoration-glow decoration-2 underline-offset-4">
                  {m.steps.lookFirst(careful.length)}
                </button>
              )}
              <button type="button" onClick={() => setHow((open) => !open)} aria-expanded={how} className="ms-auto text-sm text-soft underline underline-offset-4 hover:text-ink">
                {how ? m.steps.hideHow : m.steps.how}
              </button>
            </div>
            {how && (
              <ol className="mt-3.5 space-y-2.5 border-t border-line pt-3.5 text-sm">
                {[
                  ...(careful.length ? [m.steps.youCare(careful.length, m.careTitle)] : []),
                  ...(trips.some((trip) => !trip.saved) ? [m.trips.you] : []),
                  m.steps.youDays,
                  m.steps.youPublish(m.publish(selected.size), selection),
                  m.steps.youDelete,
                ].map((line, i) => (
                  <li key={i} className="flex gap-3">
                    <span className="mt-0.5 flex h-5 w-5 shrink-0 items-center justify-center rounded-full bg-raised text-xs font-semibold tabular-nums ring-1 ring-line">{i + 1}</span>
                    <span>{line}</span>
                  </li>
                ))}
              </ol>
            )}
          </section>
        ) : (
          <StepsCard lang={lang} steps={steps} current={current} progress={stepProgress} working={working}>
            {stopped ? (
              <div className="flex flex-wrap items-center gap-x-4 gap-y-3">
                <p className="min-w-0 flex-1">
                  <span className="font-medium">{m.steps.stopped}</span> <span className="text-soft">{m.steps.stoppedHelp}</span>
                </p>
                <button type="button" onClick={resume} className="btn-primary rounded-full px-5 py-2 text-sm font-medium">
                  {m.steps.resume}
                </button>
              </div>
            ) : (
              <p className="font-medium">{m.steps.keepOpen}</p>
            )}
          </StepsCard>
        )}
      </div>
      {note && <p className="mt-6 font-medium">{note}</p>}
      {!aiOn && <p className="mt-2 rounded-[14px] bg-raised px-4 py-3 text-sm font-medium">{m.noCareCheck}</p>}

      <div className="mt-6 flex flex-wrap items-center gap-2" role="group" aria-label={m.reviewTitle}>
        {(["days", "similar", "chosen", "left", "videos"] as View[]).map((key) => {
          const count =
            key === "similar"
              ? similar.length
              : key === "chosen"
                ? selected.size
                : key === "left"
                  ? leftSet.size
                  : key === "videos"
                    ? items.filter((item) => item.video !== null).length
                    : items.length;
          if ((key === "similar" || key === "videos") && count === 0) return null;
          return (
            <button
              key={key}
              type="button"
              aria-pressed={view === key}
              onClick={() => setView(key)}
              className={`rounded-full px-4 py-2 text-sm font-medium ring-1 transition-colors ${
                view === key ? "bg-ink text-paper ring-ink" : "bg-card text-ink ring-line hover:ring-ink/40"
              }`}
            >
              {m.views[key]} <span className="tabular-nums opacity-70">{count}</span>
            </button>
          );
        })}
      </div>
      {view === "similar" && <p className="mt-3 max-w-2xl text-sm text-soft">{m.similarHelp}</p>}

      {view === "days" ? (
      <div className="mt-8 space-y-12">
        {trips.length > 0 && <TripsSection lang={lang} home={home} trips={trips} />}
        {holidays.length > 0 && <HolidaysSection lang={lang} items={holidays} sets={holidaySets} canChoose={canChooseSets} pick={holidayPick} />}
        {careful.length > 0 && (
          <section id="look-first" className="scroll-mt-20 rounded-[24px] bg-glow-soft/60 p-4 ring-1 ring-glow/30 md:p-5">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold tracking-tight">
                  {m.careTitle}
                  <span className="ms-2 text-sm font-normal text-soft">{m.found(careful.length)}</span>
                </h2>
                <p className="mt-1 max-w-xl text-sm text-soft">{m.careHelp}</p>
              </div>
            </div>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">{cards(careful, AT_ONCE)}</div>
          </section>
        )}

        {groups.map(([day, list]) => {
          const ids = list.map((item) => item.id);
          const all = ids.every((id) => selected.has(id));
          return (
            <section key={day || "none"}>
              <div className="mb-4 flex items-baseline justify-between gap-3 border-b border-line pb-2">
                <h2 className="text-lg font-semibold tracking-tight">
                  {day ? formatDate(parseDate(day), lang) : m.noDate}
                  <span className="ms-2 text-sm font-normal text-soft">{m.found(list.length)}</span>
                </h2>
                <button type="button" onClick={() => toggle(ids, !all)} className="text-sm text-soft hover:text-ink">
                  {all ? m.dayNone : m.dayAll}
                </button>
              </div>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">{cards(list, AT_ONCE - (startOf.get(day) ?? 0))}</div>
            </section>
          );
        })}

        {aside.length > 0 && (
          <section className="rounded-[24px] bg-raised/60 p-4 ring-1 ring-line md:p-5">
            <div className="mb-4 flex flex-wrap items-baseline justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold tracking-tight">
                  {m.asideTitle}
                  <span className="ms-2 text-sm font-normal text-soft">{m.found(aside.length)}</span>
                </h2>
                <p className="mt-1 max-w-xl text-sm text-soft">{m.asideHelp}</p>
              </div>
              <button
                type="button"
                disabled={pending}
                onClick={() => hold(aside.map((item) => item.id), false)}
                className="rounded-full px-4 py-2 text-sm font-medium text-soft ring-1 ring-line hover:text-ink disabled:opacity-50"
              >
                {m.bringBack}
              </button>
            </div>
            <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">{cards(aside, 0)}</div>
          </section>
        )}
      </div>
      ) : view === "similar" ? (
        <div className="mt-6 space-y-6">
          {similar.map((list, index) => (
            <section key={list[0].group} className="rounded-[24px] bg-card/60 p-4 ring-1 ring-line">
              <h2 className="mb-3 text-sm font-semibold text-soft">{m.similarTitle(list.length, list.filter((item) => selected.has(item.id)).length)}</h2>
              <div className="grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">{cards(list, index < 4 ? AT_ONCE : 0)}</div>
            </section>
          ))}
        </div>
      ) : (
        <>
          {view === "left" && listed.length > 0 && (
            <div className="mt-6 flex flex-wrap items-center justify-between gap-3 rounded-[18px] bg-raised/70 px-5 py-4">
              <span className="text-sm text-soft">{m.leftHelp}</span>
              <button
                type="button"
                disabled={pending}
                onClick={() => setConfirming("left")}
                className="rounded-full bg-red-600 px-5 py-2 text-sm font-medium text-white hover:bg-red-700 disabled:opacity-50"
              >
                {m.discardLeft(listed.length)}
              </button>
            </div>
          )}
          <div className="mt-6 grid grid-cols-2 gap-4 sm:grid-cols-3 lg:grid-cols-4">{cards(listed, AT_ONCE)}</div>
        </>
      )}

      {viewer && (
        <ReviewViewer
          lang={lang}
          list={viewer.ids.flatMap((id) => byId.get(id) ?? [])}
          index={viewer.index}
          selected={selected}
          leftOut={leftSet}
          onChoose={(id, keep) => toggle([id], keep)}
          onMove={(index) => setViewer({ ...viewer, index })}
          onClose={() => setViewer(null)}
          wordsOf={(item) => words[item.id] ?? item.words}
          places={placeOptions}
          onPlace={(id, choice) => savePlace([id], choice)}
          onDate={(id, input) =>
            start(async () => {
              await dateInbox([id], input);
              router.refresh();
            })
          }
          onWords={writeWords}
        />
      )}

      {/* The action bar stays at the bottom of the screen; on a phone it steps aside while scrolling down, with the menu. */}
      <div className="hide-on-scroll glass fixed inset-x-3 bottom-[5.5rem] z-40 rounded-[20px] border border-line/70 shadow-[var(--shadow-lift)] min-[1120px]:safe-bottom min-[1120px]:inset-x-0 min-[1120px]:bottom-0 min-[1120px]:rounded-none min-[1120px]:border-x-0 min-[1120px]:border-b-0 min-[1120px]:shadow-none">
        <div className="mx-auto flex max-w-5xl flex-wrap items-center gap-3 px-4 py-3 md:px-8">
          {placing === "all" ? (
            <>
              <span className="basis-full text-sm font-medium sm:basis-auto">{m.placeFor(selected.size)}</span>
              <SpotPicker
                lang={lang}
                up
                known={placeOptions}
                autoFocus
                className="min-w-0 basis-full sm:flex-1 sm:basis-auto"
                onPick={(choice) => selected.size && savePlace([...selected], choice)}
                onCancel={() => setPlacing(null)}
              />
              <button type="button" disabled={pending || selected.size === 0} onClick={() => savePlace([...selected], null)} className="rounded-full px-3 py-2 text-sm text-soft hover:text-ink disabled:opacity-40">
                {m.noPlace}
              </button>
              <button type="button" onClick={() => setPlacing(null)} className="rounded-full px-4 py-2 text-sm text-soft hover:text-ink">
                {m.cancel}
              </button>
            </>
          ) : dating === "all" ? (
            <>
              {/* On a phone: the title, the date, then the buttons, each on its own row. */}
              <span className="basis-full text-sm font-medium sm:basis-auto">{m.dateFor(selected.size)}</span>
              <div className="min-w-0 basis-full sm:flex-1 sm:basis-auto">
                <DateField state={draft} onChange={setDraft} labels={dateLabels} compact />
              </div>
              <button
                type="button"
                disabled={pending || !draftReady || selected.size === 0}
                onClick={() => saveDate([...selected])}
                className="btn-primary rounded-full px-5 py-2 text-sm font-medium disabled:opacity-40"
              >
                {m.applyDate}
              </button>
              <button type="button" onClick={() => setDating(null)} className="rounded-full px-4 py-2 text-sm text-soft hover:text-ink">
                {m.cancel}
              </button>
            </>
          ) : confirming ? (
            <>
              {/* Exactly what will be deleted, small; a tap opens one large to look again (✓ there keeps it). */}
              <div className="basis-full">
                <span className="text-sm font-medium">{m.discardLeftConfirm(leftOut.length)}</span>
                <ul className="mt-2 flex gap-2 overflow-x-auto pb-1" aria-label={m.views.left}>
                  {leftOut.map((item, index) => (
                    <li key={item.id} className="shrink-0">
                      <button
                        type="button"
                        onClick={() => setViewer({ ids: leftOut.map((other) => other.id), index })}
                        aria-label={m.viewLarge}
                        className="relative block h-16 w-16 overflow-hidden rounded-lg ring-1 ring-line hover:ring-ink"
                      >
                        {/* eslint-disable-next-line @next/next/no-img-element */}
                        <img src={item.thumb} alt="" loading="lazy" className="h-full w-full object-cover" />
                        {item.video !== null && (
                          <span className="absolute bottom-0.5 start-0.5 rounded bg-black/55 px-1 text-[9px] font-semibold text-white">▶</span>
                        )}
                      </button>
                    </li>
                  ))}
                </ul>
              </div>
              <button type="button" disabled={pending} onClick={discard} className="ms-auto rounded-full bg-red-600 px-5 py-2 text-sm font-medium text-white disabled:opacity-50">
                {m.discardYes}
              </button>
              <button type="button" onClick={() => setConfirming(null)} className="rounded-full px-4 py-2 text-sm text-soft hover:text-ink">
                {m.cancel}
              </button>
            </>
          ) : (
            <>
              {/* On a phone, closed, the count is in "Publish N" itself: one row. */}
              <span className={`text-sm text-soft tabular-nums ${drawer ? "" : "max-[1119px]:hidden"}`}>{m.selected(selected.size)}</span>
              {/* On a computer these stand in the row; on a phone they open above it. */}
              <div className={`${drawer ? "flex" : "hidden"} order-first basis-full flex-wrap items-center gap-3 border-b border-line/70 pb-3 min-[1120px]:order-none min-[1120px]:contents`}>
              <button type="button" onClick={() => toggle(items.map((item) => item.id), true)} className="text-sm text-soft hover:text-ink">
                {m.all}
              </button>
              <button type="button" onClick={() => choose(items.map((item) => item.id), false)} className="text-sm text-soft hover:text-ink">
                {m.none}
              </button>
              <button
                type="button"
                disabled={pending || selected.size === 0}
                onClick={() => openDate("all")}
                className="ms-auto rounded-full px-4 py-2 text-sm font-medium text-soft ring-1 ring-line hover:text-ink disabled:opacity-40"
              >
                {m.setDate}
              </button>
              <button
                type="button"
                disabled={pending || selected.size === 0}
                onClick={() => openPlace("all")}
                className="rounded-full px-4 py-2 text-sm font-medium text-soft ring-1 ring-line hover:text-ink disabled:opacity-40"
              >
                {m.place}
              </button>
              <button
                type="button"
                disabled={pending || selected.size === 0}
                onClick={() =>
                  start(async () => {
                    const ids = [...selected].filter((id) => !items.find((item) => item.id === id)?.reprint);
                    for (let i = 0; i < ids.length; i += 100) await markOld(ids.slice(i, i + 100));
                    router.refresh();
                  })
                }
                className="rounded-full px-4 py-2 text-sm font-medium text-soft ring-1 ring-line hover:text-ink disabled:opacity-40"
              >
                {m.markOldMany}
              </button>
              <button
                type="button"
                disabled={pending || selected.size === 0}
                onClick={() => hold([...selected].filter((id) => !items.find((item) => item.id === id)?.held), true)}
                className="rounded-full px-4 py-2 text-sm font-medium text-soft ring-1 ring-line hover:text-ink disabled:opacity-40"
              >
                {m.hold}
              </button>
              {locked && <span className="text-xs text-soft">{m.steps.locked}</span>}
              {/* ✓ goes in ("publish"), ✗ is left out: "delete" takes exactly the ones left out. */}
              <button
                type="button"
                disabled={pending || locked || leftSet.size === 0}
                onClick={() => setConfirming("left")}
                className="rounded-full px-4 py-2 text-sm font-medium text-red-700 ring-1 ring-red-600/40 hover:bg-red-50 disabled:text-soft disabled:ring-line disabled:opacity-40"
              >
                {m.discardLeftShort(leftSet.size)}
              </button>
              </div>
              <button
                type="button"
                onClick={() => setDrawer((open) => !open)}
                aria-expanded={drawer}
                className="ms-auto inline-flex items-center gap-1 rounded-full px-3 py-2 text-sm font-medium text-soft ring-1 ring-line hover:text-ink min-[1120px]:hidden"
              >
                <span aria-hidden="true">{drawer ? "▾" : "▴"}</span>
                {drawer ? m.lessActions : m.moreActions}
              </button>
              <button type="button" disabled={pending || locked || selected.size === 0} onClick={publish} className="btn-primary rounded-full px-6 py-2.5 font-medium disabled:opacity-40">
                {pending ? m.publishing : m.publish(selected.size)}
              </button>
            </>
          )}
        </div>
      </div>
    </div>
  );
}
