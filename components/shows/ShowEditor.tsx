"use client";

import { useRouter } from "next/navigation";
import { useEffect, useMemo, useRef, useState, useTransition, type CSSProperties } from "react";
import { deleteShow, fillShow, saveShow, setShowAccess, suggestShow } from "@/app/actions";
import type { ShowIdeas } from "@/lib/ai";
import { ShowAccess, type AccessValue } from "./ShowAccess";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { shuffled } from "@/lib/poster";
import { clock, fillCount, openingOf, videoParts } from "@/lib/show-video";
import { ownTitle } from "@/lib/show-title";
import { useDraft, useKept } from "@/lib/use-draft";
import { SidePeek } from "../SidePeek";
import { ExpandIcon, PinIcon, PlayIcon, QuoteIcon } from "../Icons";

export type Candidate = {
  id: string;
  kind: "photo" | "story";
  /** A Live photo or a kept video: it can move for a few seconds (lib/show-movement.ts). */
  moves?: "live" | "video" | null;
  thumb: string | null;
  title: string | null;
  text: string;
  date: string | null;
  year: number | null;
  /** Its place in time, to put the slides in order ("1987-05-03-…"); null without a year. */
  when: string | null;
  personIds: string[];
};

/** The lengths to aim for (and that the AI can fill to), in minutes. */
const TARGET_MINUTES = [30, 60, 90] as const;

type Slide = { memoryId: string; caption: string };

/** Everything «לשמור» saves: the settings, the opening card, the pinned slides, the slides, who sees it. */
type Work = {
  title: string;
  seconds: number;
  showWords: boolean;
  showDates: boolean;
  motion: boolean;
  /** Live photos and kept videos move for a few seconds; false: photos only. */
  movement: boolean;
  /** The closing card after the last slide; false: it ends with the last slide. */
  endCard: boolean;
  opening: string;
  openingPhoto: boolean;
  first: string | null;
  last: string | null;
  slides: Slide[];
  seeing: AccessValue;
};

/** The film's holes along its edges, top and bottom, moving with the frames. */
const FILM_HOLES = {
  backgroundImage:
    "repeating-linear-gradient(to right, rgba(255,255,255,0.26) 0 7px, transparent 7px 14px), repeating-linear-gradient(to right, rgba(255,255,255,0.26) 0 7px, transparent 7px 14px)",
  backgroundSize: "100% 4px, 100% 4px",
  backgroundPosition: "0 5px, 0 calc(100% - 5px)",
  backgroundRepeat: "no-repeat",
} as const;

const accessKey = (value: AccessValue) => `${value.visibility}:${[...value.chosen].sort().join(",")}`;

/**
 * The pinned slides in their places, the first at the start and the last at the end; a pin whose
 * slide left goes with it. The same slide may be pinned at both: it opens the show and closes it
 * again, kept once in the list (the closing one is shown and played as a repeat).
 */
function placed(work: Work): Work {
  const has = (id: string | null) => !!id && work.slides.some((slide) => slide.memoryId === id);
  const first = has(work.first) ? work.first : null;
  const last = has(work.last) ? work.last : null;
  const only = (id: string | null) => work.slides.filter((slide) => slide.memoryId === id);
  return {
    ...work,
    first,
    last,
    slides: [...only(first), ...work.slides.filter((slide) => slide.memoryId !== first && slide.memoryId !== last), ...(last !== first ? only(last) : [])],
  };
}

/** Two versions are the same when saving would keep the same (words trimmed, the chosen people in any order). */
const fingerprint = (work: Work) =>
  JSON.stringify([
    work.title.trim(),
    work.seconds,
    work.showWords,
    work.showDates,
    work.motion,
    work.movement,
    work.endCard,
    work.opening.trim(),
    work.openingPhoto,
    work.first,
    work.last,
    work.slides.map((slide) => [slide.memoryId, slide.caption.trim()]),
    accessKey(work.seeing),
  ]);

/** A copy kept on this device, read back when it is still a whole one. */
function readWork(text: string | null): Work | null {
  if (!text) return null;
  try {
    const value = JSON.parse(text) as Work;
    const whole =
      typeof value.title === "string" &&
      typeof value.seconds === "number" &&
      [value.showWords, value.showDates, value.motion, value.openingPhoto].every((flag) => typeof flag === "boolean") &&
      typeof value.opening === "string" &&
      [value.first, value.last].every((id) => id === null || typeof id === "string") &&
      Array.isArray(value.slides) &&
      value.slides.every((slide) => typeof slide?.memoryId === "string" && typeof slide.caption === "string") &&
      typeof value.seeing?.visibility === "string" &&
      Array.isArray(value.seeing.chosen);
    return whole
      ? {
          ...value,
          title: ownTitle(value.title) ?? "",
          seconds: Math.min(60, Math.max(3, Math.round(value.seconds))),
          // A copy kept before movement came: movement on, as a new slideshow has it.
          movement: typeof value.movement === "boolean" ? value.movement : true,
          // And one kept before the closing card could be left out: with it, as before.
          endCard: typeof value.endCard === "boolean" ? value.endCard : true,
        }
      : null;
  } catch {
    return null;
  }
}

/** A small mark on a photo that moves: "LIVE" for a Live photo, a play sign for a kept video. */
function MovesMark({ kind, label, small = false }: { kind: "live" | "video"; label: string; small?: boolean }) {
  return (
    <span
      title={label}
      className={`absolute bottom-1 start-1 inline-flex items-center gap-0.5 rounded-full bg-black/65 font-semibold uppercase tracking-wide text-white ${small ? "px-1 text-[8px] leading-[13px]" : "px-1.5 text-[9px] leading-[16px]"}`}
    >
      {kind === "video" ? <PlayIcon size={small ? 7 : 8} /> : null}
      {kind === "live" ? "Live" : null}
      <span className="sr-only">{label}</span>
    </span>
  );
}

/**
 * Making a slideshow. On top its title, settings and opening card (words, and the place's main
 * photo beside them), and who sees it; then the length toward a length to aim for, with the AI to
 * fill it. Below, side by side on a computer and as two switches on a phone: the slides in order
 * (a number to type for its place, drag, the arrows, one pinned first and one last, words for this
 * show only) and every photo and story to tap in or out. Any of them opens large beside the editor
 * (components/SidePeek.tsx). The bar at the bottom keeps the length in sight while scrolling. Changes
 * are kept on this device until saved, so a reload loses nothing. It can be played and downloaded as
 * a video (app/shows/[id]/video).
 */
export function ShowEditor({
  lang,
  show,
  initialSlides,
  candidates,
  people,
  canDelete,
  access = null,
  aiOn = false,
  coverId = null,
}: {
  lang: Lang;
  show: {
    id: string;
    title: string;
    seconds: number;
    showWords: boolean;
    showDates: boolean;
    motion: boolean;
    movement: boolean;
    endCard: boolean;
    opening: string | null;
    openingPhoto: boolean;
    first: string | null;
    last: string | null;
  };
  initialSlides: { memoryId: string; caption: string | null }[];
  candidates: Candidate[];
  people: { id: string; name: string }[];
  canDelete: boolean;
  /** For its maker: who sees it (components/shows/ShowAccess.tsx). */
  access?: { visibility: "private" | "chosen" | "all"; chosen: string[]; members: { id: string; name: string }[] } | null;
  /** The AI is on: it may suggest photos to add, an order and a title, and fill to a length. */
  aiOn?: boolean;
  /** The place's main photo (on top of the home page), for the opening card. */
  coverId?: string | null;
}) {
  const t = MESSAGES[lang];
  const router = useRouter();

  // The saved version, the copy kept on this device (when it differs), and this visit's changes.
  const saved = useMemo<Work>(
    () =>
      placed({
        // Its own title only: the name it got when made is not written anywhere (lib/show-title.ts).
        title: ownTitle(show.title) ?? "",
        seconds: show.seconds,
        showWords: show.showWords,
        showDates: show.showDates,
        motion: show.motion,
        movement: show.movement,
        endCard: show.endCard,
        opening: show.opening ?? "",
        openingPhoto: show.openingPhoto,
        first: show.first,
        last: show.last,
        slides: initialSlides.map((slide) => ({ memoryId: slide.memoryId, caption: slide.caption ?? "" })),
        seeing: { visibility: access?.visibility ?? "private", chosen: access?.chosen ?? [] },
      }),
    [show, initialSlides, access],
  );
  const [keptText, keep] = useKept(`show:${show.id}`);
  const kept = useMemo(() => {
    const value = readWork(keptText);
    return value && fingerprint(value) !== fingerprint(saved) ? placed(value) : null;
  }, [keptText, saved]);
  const [edits, setEdits] = useState<Work | null>(null);
  const work = edits ?? kept ?? saved;
  const dirty = fingerprint(work) !== fingerprint(saved);
  const { title, seconds, slides, seeing } = work;
  /** The first slide closes the show too. */
  const repeat = !!work.first && work.last === work.first;

  // Each change is kept on this device as it is made; once it is saved the copy is let go.
  useEffect(() => {
    if (edits) keep(fingerprint(edits) === fingerprint(saved) ? null : JSON.stringify(edits));
  }, [edits, saved, keep]);

  const [pane, setPane] = useState<"show" | "add">("show");
  // The film under the length: open unless closed on this device.
  const [filmView, setFilmView] = useDraft("shows-film", "on");
  const film = filmView !== "off";
  // Its frames small or large, as chosen on this device.
  const [filmSize, setFilmSize] = useDraft("shows-film-size", "small");
  const big = filmSize === "big";
  // The frames: small on a phone (the dock leaves room for the lists); on a computer small or large.
  const frame = big
    ? { w: "w-[72px] md:w-[168px]", h: "h-[48px] md:h-[108px]", wide: "w-[120px] md:w-[260px]", thumb: "w-[44px] md:w-[100px]", text: "text-[8px] md:text-[12px]" }
    : { w: "w-[72px] md:w-[92px]", h: "h-[48px] md:h-[60px]", wide: "w-[120px] md:w-[140px]", thumb: "w-[44px] md:w-[54px]", text: "text-[8px] md:text-[9px]" };
  const filmRef = useRef<HTMLDivElement>(null);
  // The dock at the bottom (saving, playing, the film): its height, so the photos' box ends above it.
  const dockRef = useRef<HTMLDivElement>(null);
  const [dockHeight, setDockHeight] = useState(96);
  /** Bring the film's start or end into sight (after the change is drawn), to see what came in there. */
  const filmTo = (where: "start" | "end") => {
    if (!film) setFilmView("on");
    requestAnimationFrame(() => {
      const strip = filmRef.current;
      if (!strip) return;
      const far = strip.scrollWidth;
      const rtl = getComputedStyle(strip).direction === "rtl";
      strip.scrollTo({ left: where === "start" ? 0 : rtl ? -far : far, behavior: "smooth" });
    });
  };
  const [year, setYear] = useState<string>("");
  const [person, setPerson] = useState<string>("");
  const [dragging, setDragging] = useState<number | null>(null);
  // The slide just moved by its number, and its new place (from 1), for a short while.
  const [moved, setMoved] = useState<{ id: string; to: number } | null>(null);
  const [pinning, setPinning] = useState<string | null>(null);
  const [state, setState] = useState<"idle" | "saved" | "error">("idle");
  const [ideas, setIdeas] = useState<ShowIdeas | null>(null);
  const [asking, setAsking] = useState(false);
  const [askError, setAskError] = useState(false);
  const [target, setTarget] = useState<number>(60);
  const [filling, setFilling] = useState(false);
  const [fillNote, setFillNote] = useState<string | null>(null);
  const [fillError, setFillError] = useState(false);
  // A photo looked at large beside the editor, and the one on show there.
  const [peek, setPeek] = useState<{ id: string; n: number } | null>(null);
  const [peekAt, setPeekAt] = useState<string | null>(null);
  const [pending, start] = useTransition();

  /** Every change goes through here: the pinned slides stay in their places. */
  const change = (next: (current: Work) => Work) => {
    setEdits((current) => placed(next(current ?? kept ?? saved)));
    setState("idle");
  };
  const set = <K extends keyof Work>(key: K, value: Work[K]) => change((current) => ({ ...current, [key]: value }));
  const setSlides = (next: (list: Slide[]) => Slide[]) => change((current) => ({ ...current, slides: next(current.slides) }));
  const look = (id: string) => setPeek((was) => ({ id, n: (was?.n ?? 0) + 1 }));

  const ask = async () => {
    setAsking(true);
    setAskError(false);
    const result = await suggestShow(show.id, lang).catch(() => ({ ok: false as const, error: "failed" }));
    setAsking(false);
    if (result.ok) setIdeas(result.ideas);
    else setAskError(true);
  };
  const addIdeas = (ids: string[]) =>
    setSlides((current) => [...current, ...ids.filter((id) => !current.some((slide) => slide.memoryId === id)).map((memoryId) => ({ memoryId, caption: "" }))]);
  const byId = useMemo(() => new Map(candidates.map((candidate) => [candidate.id, candidate])), [candidates]);
  const cover = coverId ? byId.get(coverId) : undefined;
  /** Where each memory stands in the slideshow, from 1. */
  const position = new Map(slides.map((slide, index) => [slide.memoryId, index + 1]));
  const fill = async () => {
    const count = fillCount(target, seconds, frames);
    setFillError(false);
    if (count <= 0) {
      setFillNote(t.shows.ai.full);
      return;
    }
    setFilling(true);
    setFillNote(null);
    const result = await fillShow({ id: show.id, slideIds: slides.map((slide) => slide.memoryId), count }).catch(() => ({ ok: false as const, error: "failed" }));
    setFilling(false);
    if (!result.ok) {
      setFillError(true);
      return;
    }
    const fresh = result.ids.filter((id) => byId.has(id) && !position.has(id));
    addIdeas(fresh);
    setFillNote(fresh.length ? t.shows.ai.filled(fresh.length) : t.shows.ai.none);
  };

  // The length: the video's own (with its title and closing cards), and how far from the aim. The
  // slides in the list, and the ones played (the first again at the end when it closes the show).
  const count = slides.length;
  const frames = count + (repeat ? 1 : 0);
  // The opening card holds only what was written for it, or the main photo alone, or is left out.
  const opener = openingOf({ title: title.trim() || null, words: work.opening.trim() || null, photo: work.openingPhoto && !!cover?.thumb });
  const timed = videoParts(frames, seconds, { opening: opener, words: !!work.opening.trim(), endCard: work.endCard });
  useEffect(() => {
    const dock = dockRef.current;
    if (!dock) return;
    const observer = new ResizeObserver(() => setDockHeight(dock.offsetHeight));
    observer.observe(dock);
    return () => observer.disconnect();
  }, []);
  const room = { "--dock": `${dockHeight}px` } as CSSProperties;
  const total = frames ? timed.total : 0;
  const need = Math.ceil((target * 60) / seconds);
  const targetLabel = t.shows.length(target * 60);
  const status = frames < need ? t.shows.meter.toGo(need - frames, targetLabel) : frames === need ? t.shows.meter.reached(targetLabel) : t.shows.meter.over(targetLabel, need);
  const lengthText = frames ? t.shows.length(total) : clock(0);
  const share = `${Math.min(100, (frames / need) * 100)}%`;
  // The slides that may move: not past the pinned ones.
  const low = work.first ? 1 : 0;
  const high = work.last && !repeat ? count - 2 : count - 1;
  const pinnedAs = (id: string) => (id === work.first ? (repeat ? "both" : "first") : id === work.last ? "last" : null);

  const years = useMemo(
    () => [...new Set(candidates.map((candidate) => candidate.year).filter((value): value is number => value !== null))].sort((a, b) => a - b),
    [candidates],
  );
  const shown = candidates.filter(
    (candidate) => (!year || String(candidate.year) === year) && (!person || candidate.personIds.includes(person)),
  );

  function move(from: number, to: number) {
    if (to < 0 || to >= slides.length || from === to) return;
    setSlides((list) => {
      const next = [...list];
      const [item] = next.splice(from, 1);
      next.splice(to, 0, item);
      return next;
    });
  }

  /**
   * A slide's place typed as a number, from 1: it moves there at once, within the places the pins
   * leave free. The list stays where it is; a note in the dock says where it went and can show it.
   */
  function moveTo(index: number, field: HTMLInputElement) {
    const n = Number.parseInt(field.value.replace(/\D/g, ""), 10);
    const to = Number.isNaN(n) ? index : Math.min(high, Math.max(low, n - 1));
    field.value = String(index + 1);
    if (to === index) return;
    const id = slides[index].memoryId;
    move(index, to);
    setMoved({ id, to: to + 1 });
    setTimeout(() => setMoved((was) => (was?.id === id ? null : was)), 8000);
  }
  const showMoved = (id: string) => document.getElementById(`slide-${id}`)?.scrollIntoView({ block: "center", behavior: "smooth" });

  /** A tap on a photo to choose from: in at the end (before one pinned last), or out again. */
  function toggleSlide(id: string) {
    setSlides((list) => (list.some((slide) => slide.memoryId === id) ? list.filter((slide) => slide.memoryId !== id) : [...list, { memoryId: id, caption: "" }]));
  }

  /** Pin a slide first, last or at both ends (another pinned there lets go), or unpin it. */
  function pin(id: string, where: "first" | "last" | "both" | null) {
    change((current) => ({
      ...current,
      first: where === "first" || where === "both" ? id : current.first === id ? null : current.first,
      last: where === "last" || where === "both" ? id : current.last === id ? null : current.last,
    }));
    setPinning(null);
    if (where) filmTo(where === "first" ? "start" : "end");
  }

  /** The slides in time (those without a year at the end), or shuffled anew; the pinned ones stay. */
  function reorder(how: "time" | "shuffle") {
    setSlides((list) => {
      if (how === "shuffle") return shuffled(list.length, Math.floor(Math.random() * 2 ** 31) + 1).map((n) => list[n]);
      const when = (slide: Slide) => byId.get(slide.memoryId)?.when ?? null;
      return [...list].sort((a, b) => {
        const x = when(a);
        const y = when(b);
        if (x === y) return 0;
        if (x === null) return 1;
        if (y === null) return -1;
        return x < y ? -1 : 1;
      });
    });
  }

  function save(then?: () => void) {
    const snapshot = work;
    // What is saved stays on screen while the saved version comes back.
    setEdits(snapshot);
    start(async () => {
      const result = await saveShow({
        id: show.id,
        title: snapshot.title.trim() || t.shows.newTitle,
        seconds: snapshot.seconds,
        showWords: snapshot.showWords,
        showDates: snapshot.showDates,
        motion: snapshot.motion,
        movement: snapshot.movement,
        endCard: snapshot.endCard,
        opening: snapshot.opening,
        openingPhoto: snapshot.openingPhoto,
        first: snapshot.first,
        last: snapshot.last,
        slides: snapshot.slides.map((slide) => ({ memoryId: slide.memoryId, caption: slide.caption.trim() || null })),
      });
      let ok = result.ok;
      // Who sees it is saved with it, only when it changed.
      if (ok && access && accessKey(snapshot.seeing) !== accessKey(saved.seeing)) {
        ok = (await setShowAccess({ id: show.id, visibility: snapshot.seeing.visibility, memberIds: snapshot.seeing.chosen })).ok;
      }
      setState(ok ? "saved" : "error");
      if (ok) {
        keep(null);
        router.refresh();
        then?.();
      }
    });
  }

  const toggle = (label: string, key: "showWords" | "showDates" | "motion" | "endCard") => (
    <label className="flex items-center gap-2">
      <input type="checkbox" checked={work[key]} onChange={(event) => set(key, event.target.checked)} className="h-4 w-4 accent-[var(--ink)]" />
      {label}
    </label>
  );
  const quiet = "rounded-full bg-card px-4 py-1.5 text-sm font-medium ring-1 ring-line hover:ring-ink/40";

  return (
    <div className="space-y-8" style={room}>
      {edits === null && kept && (
        <div className="flex flex-wrap items-center gap-x-4 gap-y-2 rounded-[16px] bg-glow-soft px-4 py-3 text-sm ring-1 ring-glow/30" role="status">
          <p className="me-auto">{t.shows.kept}</p>
          <button
            type="button"
            onClick={() => {
              keep(null);
              setEdits(null);
            }}
            className="font-medium underline underline-offset-4 hover:no-underline"
          >
            {t.shows.dropKept}
          </button>
        </div>
      )}

      <header className="space-y-4">
        <input
          value={title}
          onChange={(event) => set("title", event.target.value)}
          maxLength={120}
          dir="auto"
          aria-label={t.shows.titleLabel}
          placeholder={t.shows.titlePlaceholder}
          className="w-full border-b border-line bg-transparent pb-2 text-3xl font-semibold tracking-tight outline-none transition-colors hover:border-ink/40 focus:border-ink md:text-4xl"
        />
        {/* Two cards side by side, as tall as each other: what the opening card holds, and how it plays and who sees it. */}
        <div className="grid grid-cols-1 gap-3 lg:grid-cols-2">
          <section aria-label={t.shows.panel.opening} className="flex flex-col gap-3 rounded-[20px] bg-card p-4 ring-1 ring-line">
            <h2 className="text-sm font-semibold">{t.shows.panel.opening}</h2>
            <label className="block">
              <span className="mb-1 block text-sm text-soft">{t.shows.opening.words}</span>
              <textarea
                value={work.opening}
                onChange={(event) => set("opening", event.target.value)}
                maxLength={600}
                rows={2}
                dir="auto"
                placeholder={t.shows.opening.wordsHelp}
                className="field resize-y text-sm leading-snug"
              />
            </label>
            {cover?.thumb && (
              <label className="mt-auto flex cursor-pointer items-start gap-3 border-t border-line pt-3 text-sm">
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img src={cover.thumb} alt="" className="h-14 w-14 shrink-0 rounded-[10px] object-cover" />
                <span className="min-w-0">
                  <span className="flex items-center gap-2 font-medium">
                    <input
                      type="checkbox"
                      checked={work.openingPhoto}
                      onChange={(event) => {
                        set("openingPhoto", event.target.checked);
                        // It comes into the film's first frame, in sight.
                        if (event.target.checked) filmTo("start");
                      }}
                      className="h-4 w-4 shrink-0 accent-[var(--ink)]"
                    />
                    {t.shows.opening.photo}
                  </span>
                  <span className="mt-1 block text-xs leading-snug text-soft">{t.shows.opening.photoHelp}</span>
                </span>
              </label>
            )}
          </section>
          <section aria-label={t.shows.panel.play} className="flex flex-col gap-3 rounded-[20px] bg-card p-4 ring-1 ring-line">
            <h2 className="text-sm font-semibold">{t.shows.panel.play}</h2>
            <label className="flex items-center gap-3 text-sm">
              <input
                type="range"
                min={3}
                max={60}
                value={seconds}
                onChange={(event) => set("seconds", Number(event.target.value))}
                className="min-w-0 flex-1 accent-[var(--ink)] sm:max-w-56"
              />
              <span className="shrink-0 tabular-nums">{t.shows.seconds(seconds)}</span>
            </label>
            <div className="flex flex-wrap items-center gap-x-6 gap-y-2 text-sm">
              {toggle(t.shows.showWords, "showWords")}
              {toggle(t.shows.showDates, "showDates")}
              {toggle(t.shows.motion, "motion")}
              {toggle(t.shows.endCard, "endCard")}
            </div>
            {/* Movement: Live photos and kept videos move once and stop (lib/show-movement.ts), or photos only. */}
            <div className="flex flex-wrap items-center gap-x-3 gap-y-1.5 text-sm">
              <span className="text-soft">{t.shows.movement.label}</span>
              <div role="radiogroup" aria-label={t.shows.movement.label} className="inline-flex rounded-full bg-paper p-1 ring-1 ring-line">
                {([true, false] as const).map((on) => (
                  <button
                    key={String(on)}
                    type="button"
                    role="radio"
                    aria-checked={work.movement === on}
                    onClick={() => set("movement", on)}
                    className={`rounded-full px-3 py-1 text-sm font-medium ${work.movement === on ? "bg-ink text-paper" : "text-soft hover:text-ink"}`}
                  >
                    {on ? t.shows.movement.auto : t.shows.movement.still}
                  </button>
                ))}
              </div>
              <span className="basis-full text-xs leading-snug text-soft">{work.movement ? t.shows.movement.help : t.shows.movement.stillHelp}</span>
            </div>
            {access && (
              <div className="mt-auto border-t border-line pt-3">
                <ShowAccess lang={lang} value={seeing} members={access.members} onChange={(value) => set("seeing", value)} />
              </div>
            )}
          </section>
        </div>
      </header>

      <section aria-label={t.shows.meter.label} className="rounded-[24px] bg-card p-4 ring-1 ring-line sm:p-5">
        <div className="flex flex-wrap items-end justify-between gap-x-6 gap-y-3">
          <p className="flex flex-wrap items-baseline gap-x-3 gap-y-1">
            <span className="text-3xl font-semibold tracking-tight">{lengthText}</span>
            <span className="text-sm text-soft">
              {t.shows.slides(frames)}
              {frames > 0 && <span className="tabular-nums"> · {clock(total)}</span>}
            </span>
          </p>
          <div role="radiogroup" aria-label={t.shows.meter.target} className="inline-flex rounded-full bg-paper p-1 ring-1 ring-line">
            {TARGET_MINUTES.map((minutes) => (
              <button
                key={minutes}
                type="button"
                role="radio"
                aria-checked={target === minutes}
                onClick={() => {
                  setTarget(minutes);
                  setFillNote(null);
                }}
                className={`rounded-full px-3.5 py-1.5 text-sm font-medium ${target === minutes ? "bg-ink text-paper" : "text-soft hover:text-ink"}`}
              >
                {t.shows.length(minutes * 60)}
              </button>
            ))}
          </div>
        </div>
        <div className="mt-4 h-2 overflow-hidden rounded-full bg-raised" aria-hidden="true">
          <div className="h-full rounded-full bg-glow transition-[width] duration-300" style={{ width: share }} />
        </div>
        <div className="mt-3 flex flex-wrap items-center gap-x-4 gap-y-2">
          <p className="me-auto text-sm">{status}</p>
          {aiOn && count < need && (
            <button type="button" disabled={filling} onClick={() => void fill()} title={t.shows.ai.fillHelp} className="btn-primary rounded-full px-4 py-1.5 text-sm font-medium disabled:opacity-50">
              {filling ? t.shows.ai.filling : t.shows.ai.fillWith}
            </button>
          )}
        </div>
        {fillNote && (
          <p className="mt-2 text-sm text-soft" aria-live="polite">
            {fillNote}
          </p>
        )}
        {fillError && <p className="mt-2 text-sm text-red-600">{t.common.error}</p>}
      </section>

      {/* On a phone the switch stays under the site's bar while scrolling; on a computer each column's head does. */}
      <div className="sticky top-14 z-10 bg-paper/95 py-2 backdrop-blur lg:hidden">
      <div className="flex rounded-full bg-paper p-1 ring-1 ring-line">
        {(["show", "add"] as const).map((key) => (
          <button
            key={key}
            type="button"
            aria-pressed={pane === key}
            onClick={() => setPane(key)}
            className={`flex-1 rounded-full px-3 py-2 text-sm font-medium ${pane === key ? "bg-ink text-paper" : "text-soft"}`}
          >
            {key === "show" ? `${t.shows.chosen} · ${frames}` : t.shows.add}
          </button>
        ))}
      </div>
      </div>

      <div className="grid grid-cols-1 gap-8 lg:grid-cols-2 lg:items-start">
        <section className={`min-w-0 ${pane === "show" ? "" : "hidden lg:block"}`}>
          <div className="mb-1 flex min-h-[3.875rem] flex-wrap items-center gap-2 pb-2 lg:sticky lg:top-14 lg:z-10 lg:-mx-1 lg:bg-paper lg:px-1 lg:pt-2">
            <h2 className="me-auto text-xl font-semibold tracking-tight">{t.shows.chosen}</h2>
            {count > 1 && (
              <>
                <button type="button" onClick={() => reorder("time")} className={quiet}>
                  {t.shows.byTime}
                </button>
                <button type="button" onClick={() => reorder("shuffle")} className={quiet}>
                  {t.shows.shuffle}
                </button>
              </>
            )}
            {aiOn && (
              <button type="button" disabled={asking} onClick={() => void ask()} className="rounded-full bg-glow-soft px-4 py-1.5 text-sm font-medium ring-1 ring-glow/40 hover:ring-glow disabled:opacity-50">
                {asking ? t.shows.ai.thinking : t.shows.ai.title}
              </button>
            )}
          </div>
          {askError && <p className="mb-3 text-sm text-red-600">{t.common.error}</p>}
          {ideas && (
            <div className="mb-4 space-y-3 rounded-[20px] bg-glow-soft/60 p-4 ring-1 ring-glow/30">
              <div className="flex items-start gap-3">
                <p className="me-auto text-sm text-soft">{t.shows.ai.help}</p>
                <button type="button" onClick={() => setIdeas(null)} aria-label={t.shows.close} className="rounded-full px-2 text-lg leading-none text-soft hover:text-ink">
                  ×
                </button>
              </div>
              {ideas.advice && (
                <p dir="auto" className="text-[15px] leading-relaxed">
                  {ideas.advice}
                </p>
              )}
              <div className="flex flex-wrap gap-2">
                {ideas.title && ideas.title !== title && (
                  <button type="button" onClick={() => set("title", ideas.title)} className={quiet}>
                    {t.shows.ai.useTitle(ideas.title)}
                  </button>
                )}
                {ideas.order.length > 1 && (
                  <button
                    type="button"
                    onClick={() => {
                      // The AI's order for what is in the show now; anything it left out stays at the end.
                      const rank = new Map(ideas.order.map((id, index) => [id, index]));
                      setSlides((current) => [...current].sort((a, b) => (rank.get(a.memoryId) ?? 1e9) - (rank.get(b.memoryId) ?? 1e9)));
                    }}
                    className={quiet}
                  >
                    {t.shows.ai.order}
                  </button>
                )}
                {ideas.add.some((item) => !position.has(item.id)) && (
                  <button type="button" onClick={() => addIdeas(ideas.add.map((item) => item.id))} className={quiet}>
                    {t.shows.ai.addAll(ideas.add.filter((item) => !position.has(item.id)).length)}
                  </button>
                )}
              </div>
              {ideas.add.length === 0 ? (
                <p className="text-sm text-soft">{t.shows.ai.none}</p>
              ) : (
                <ul className="grid grid-cols-2 gap-3 sm:grid-cols-3">
                  {ideas.add.map((item) => {
                    const card = byId.get(item.id);
                    if (!card) return null;
                    const added = position.has(item.id);
                    return (
                      <li key={item.id} className={`overflow-hidden rounded-[16px] bg-card ring-1 ring-line ${added ? "opacity-60" : ""}`}>
                        {card.thumb ? (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={card.thumb} alt="" loading="lazy" className="aspect-[4/3] w-full object-cover" />
                        ) : (
                          <p dir="auto" className="line-clamp-4 aspect-[4/3] bg-glow-soft p-3 text-sm">
                            {card.title || card.text}
                          </p>
                        )}
                        <div className="space-y-2 p-2.5">
                          <p className="text-[11px] text-faint">{card.date}</p>
                          <p dir="auto" className="text-[13px] leading-snug">
                            {item.why}
                          </p>
                          <button
                            type="button"
                            disabled={added}
                            onClick={() => addIdeas([item.id])}
                            className="w-full rounded-full bg-ink py-1.5 text-xs font-semibold text-paper disabled:bg-raised disabled:text-soft"
                          >
                            {added ? t.shows.inShow : t.shows.ai.add}
                          </button>
                        </div>
                      </li>
                    );
                  })}
                </ul>
              )}
            </div>
          )}
          {count === 0 ? (
            <p className="rounded-[20px] bg-card p-6 text-soft ring-1 ring-line">{t.shows.chosenEmpty}</p>
          ) : (
            // No scroll anchoring here: a slide moved by its number goes away, the page stays where you are.
            <ol className="space-y-1.5 [overflow-anchor:none]">
              {slides.map((slide, index) => {
                const card = byId.get(slide.memoryId);
                if (!card) return null;
                const pinned = pinnedAs(slide.memoryId);
                const choosing = pinning === slide.memoryId;
                return (
                  <li
                    key={slide.memoryId}
                    draggable={!pinned}
                    onDragStart={() => setDragging(index)}
                    onDragOver={(event) => {
                      if (pinned) return;
                      event.preventDefault();
                      if (dragging !== null && dragging !== index) {
                        move(dragging, index);
                        setDragging(index);
                      }
                    }}
                    onDragEnd={() => setDragging(null)}
                    id={`slide-${slide.memoryId}`}
                    className={`flex flex-wrap items-center gap-2.5 rounded-[16px] bg-card p-2 ${peekAt === slide.memoryId || moved?.id === slide.memoryId ? "ring-2 ring-glow" : pinned ? "ring-1 ring-glow/50" : "ring-1 ring-line"} ${dragging === index ? "opacity-60" : ""}`}
                  >
                    {/* Its place, as a number to change: Enter (or leaving the box) moves it there. */}
                    <input
                      key={index}
                      type="text"
                      inputMode="numeric"
                      enterKeyHint="done"
                      autoComplete="off"
                      defaultValue={index + 1}
                      disabled={!!pinned}
                      aria-label={`${t.shows.place}: ${index + 1}`}
                      title={pinned ? undefined : t.shows.placeHelp}
                      onFocus={(event) => event.currentTarget.select()}
                      onKeyDown={(event) => {
                        if (event.key === "Enter") {
                          event.preventDefault();
                          moveTo(index, event.currentTarget);
                          event.currentTarget.blur();
                        } else if (event.key === "Escape") {
                          event.currentTarget.value = String(index + 1);
                          event.currentTarget.blur();
                        }
                      }}
                      onBlur={(event) => moveTo(index, event.currentTarget)}
                      className="w-10 shrink-0 rounded-[10px] bg-raised px-1 sm:w-12 py-1.5 text-center text-base font-semibold tabular-nums ring-1 ring-line hover:ring-ink/40 focus:bg-card focus:outline-none focus:ring-2 focus:ring-glow disabled:bg-transparent disabled:ring-0"
                    />
                    <button
                      type="button"
                      onClick={() => look(slide.memoryId)}
                      aria-label={t.shows.bigger}
                      title={t.shows.bigger}
                      className="print relative h-14 w-14 shrink-0 cursor-zoom-in"
                    >
                      {card.thumb ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={card.thumb} alt="" loading="lazy" className="h-full w-full object-cover" />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center bg-glow-soft text-glow">
                          <QuoteIcon size={18} />
                        </span>
                      )}
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className="flex flex-wrap items-center gap-x-2 text-[11px] text-faint">
                        {card.date && <span>{card.date}</span>}
                        {pinned && (
                          <span className="inline-flex items-center gap-0.5 font-semibold text-ink">
                            <PinIcon size={11} className="text-glow" />
                            {pinned === "both" ? t.shows.pin.bothOn : pinned === "first" ? t.shows.pin.startOn : t.shows.pin.endOn}
                          </span>
                        )}
                      </p>
                      <textarea
                        dir={slide.caption || !/[֐-׿]/.test(card.text) ? "auto" : "rtl"}
                        value={slide.caption}
                        onChange={(event) => {
                          const value = event.target.value;
                          setSlides((list) => list.map((item) => (item.memoryId === slide.memoryId ? { ...item, caption: value } : item)));
                        }}
                        placeholder={[card.title, card.text].filter(Boolean).join(" · ") || t.shows.captionPlaceholder}
                        rows={1}
                        maxLength={2000}
                        title={t.shows.captionHelp}
                        className="field mt-0.5 max-h-9 resize-none overflow-hidden px-2.5 py-1.5 text-sm leading-snug [field-sizing:content] focus:max-h-40 focus:overflow-auto"
                      />
                    </div>
                    <div className="flex shrink-0 items-center text-soft">
                        <button
                          type="button"
                          onClick={() => setPinning(choosing ? null : slide.memoryId)}
                          aria-pressed={!!pinned}
                          aria-expanded={choosing}
                          aria-label={t.shows.pin.button}
                          title={`${t.shows.pin.button}: ${t.shows.pin.help}`}
                          className={`rounded-full px-1.5 py-1.5 hover:bg-raised ${pinned ? "text-glow" : ""} ${choosing ? "bg-raised" : ""}`}
                        >
                          <PinIcon size={15} />
                        </button>
                        <button type="button" onClick={() => move(index, index - 1)} disabled={!!pinned || index <= low} aria-label={t.shows.moveUp} className="rounded-full px-1.5 py-1.5 hover:bg-raised disabled:opacity-30">
                          ↑
                        </button>
                        <button type="button" onClick={() => move(index, index + 1)} disabled={!!pinned || index >= high} aria-label={t.shows.moveDown} className="rounded-full px-1.5 py-1.5 hover:bg-raised disabled:opacity-30">
                          ↓
                        </button>
                        <button
                          type="button"
                          onClick={() => setSlides((list) => list.filter((item) => item.memoryId !== slide.memoryId))}
                          aria-label={t.shows.remove}
                          className="rounded-full px-1.5 py-1.5 hover:bg-raised hover:text-red-600"
                        >
                          ×
                        </button>
                      </div>
                    {choosing && (
                      <div className="flex basis-full flex-wrap items-center justify-end gap-1.5" role="group" aria-label={t.shows.pin.button}>
                        {(["first", "last", "both"] as const).map((where) => (
                          <button
                            key={where}
                            type="button"
                            aria-pressed={pinned === where}
                            onClick={() => pin(slide.memoryId, where)}
                            className={`rounded-full px-3 py-1 text-xs font-medium ${pinned === where ? "bg-ink text-paper" : "ring-1 ring-line hover:ring-ink/40"}`}
                          >
                            {where === "first" ? t.shows.pin.start : where === "last" ? t.shows.pin.end : t.shows.pin.both}
                          </button>
                        ))}
                        {pinned && (
                          <button type="button" onClick={() => pin(slide.memoryId, null)} className="rounded-full px-3 py-1 text-xs font-medium text-soft ring-1 ring-line hover:text-ink hover:ring-ink/40">
                            {t.shows.pin.off}
                          </button>
                        )}
                        <button type="button" onClick={() => setPinning(null)} aria-label={t.common.cancel} className="rounded-full px-2 py-1 text-soft hover:bg-raised">
                          ×
                        </button>
                      </div>
                    )}
                  </li>
                );
              })}
              {repeat && (() => {
                const card = byId.get(slides[0].memoryId);
                if (!card) return null;
                return (
                  <li className={`flex items-center gap-2.5 rounded-[16px] bg-card p-2 ${peekAt === card.id ? "ring-2 ring-glow" : "ring-1 ring-glow/50"}`}>
                    <button type="button" onClick={() => look(card.id)} aria-label={t.shows.bigger} title={t.shows.bigger} className="print relative h-14 w-14 shrink-0 cursor-zoom-in">
                      {card.thumb ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={card.thumb} alt="" loading="lazy" className="h-full w-full object-cover" />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center bg-glow-soft text-glow">
                          <QuoteIcon size={18} />
                        </span>
                      )}
                      <span className="absolute start-0.5 top-0.5 rounded-full bg-black/60 px-1.5 text-[10px] font-semibold leading-4 tabular-nums text-white" aria-hidden="true">
                        {frames}
                      </span>
                    </button>
                    <div className="min-w-0 flex-1">
                      <p className="inline-flex items-center gap-0.5 text-[11px] font-semibold">
                        <PinIcon size={11} className="text-glow" />
                        {t.shows.pin.again}
                      </p>
                      <p className="mt-0.5 text-sm text-soft">{t.shows.pin.againHelp}</p>
                    </div>
                    <button
                      type="button"
                      onClick={() => change((current) => ({ ...current, last: null }))}
                      aria-label={t.shows.pin.againOff}
                      title={t.shows.pin.againOff}
                      className="shrink-0 rounded-full px-1.5 py-1.5 text-soft hover:bg-raised hover:text-red-600"
                    >
                      ×
                    </button>
                  </li>
                );
              })()}
            </ol>
          )}
          {count > 0 && <p className="mt-2 text-xs text-faint">{t.shows.captionHelp}</p>}
          {count > 0 && (
            // On a phone the bar below has no room for it; the video is made best on a computer anyway.
            <button
              type="button"
              disabled={pending}
              onClick={() => save(() => router.push(`/shows/${show.id}/video`))}
              className="mt-4 rounded-full px-5 py-2 text-sm font-medium ring-1 ring-line hover:ring-ink/40 disabled:opacity-40 sm:hidden"
            >
              {t.shows.video}
            </button>
          )}
        </section>

        {/* On a computer it stays beside the slides; its head stays and only the photos scroll, inside
            a box with room for the chosen ones' frames, so nothing sticks out at its edges. */}
        <section className={`min-w-0 ${pane === "add" ? "lg:flex" : "hidden lg:flex"} lg:sticky lg:top-14 lg:max-h-[calc(100dvh_-_5rem_-_var(--dock))] lg:flex-col lg:pt-2`}>
          <div className="mb-1 flex min-h-[2.625rem] shrink-0 flex-wrap items-center gap-2 pb-2">
            <h2 className="me-auto text-xl font-semibold tracking-tight">{t.shows.add}</h2>
            <select value={year} onChange={(event) => setYear(event.target.value)} className="field py-1.5 text-sm" style={{ width: "auto" }}>
              <option value="">{t.shows.filterYear}</option>
              {years.map((value) => (
                <option key={value} value={value}>
                  {value}
                </option>
              ))}
            </select>
            {people.length > 0 && (
              <select value={person} onChange={(event) => setPerson(event.target.value)} className="field py-1.5 text-sm" style={{ width: "auto" }}>
                <option value="">{t.shows.filterPerson}</option>
                {people.map((item) => (
                  <option key={item.id} value={item.id}>
                    {item.name}
                  </option>
                ))}
              </select>
            )}
          </div>
          <p className="mb-2 shrink-0 text-xs text-faint">{t.shows.addHelp}</p>
          <div className="lg:-mx-1.5 lg:min-h-0 lg:flex-1 lg:overflow-y-auto lg:overscroll-contain lg:rounded-[14px] lg:px-1.5 lg:pb-2 lg:pt-1.5">
          <ul className="grid grid-cols-3 gap-2 sm:grid-cols-4 xl:grid-cols-5">
            {shown.map((candidate) => {
              const at = position.get(candidate.id);
              return (
                <li key={candidate.id} className="group relative">
                  <button
                    type="button"
                    aria-pressed={at !== undefined}
                    onClick={() => toggleSlide(candidate.id)}
                    className={`print relative block aspect-square w-full ${at !== undefined ? "ring-4 ring-ink" : ""} ${peekAt === candidate.id ? "outline outline-[3px] outline-offset-[3px] outline-glow" : ""}`}
                  >
                    {candidate.thumb ? (
                      // eslint-disable-next-line @next/next/no-img-element
                      <img src={candidate.thumb} alt={candidate.text.slice(0, 80)} loading="lazy" className="h-full w-full object-cover" />
                    ) : (
                      <span dir="auto" className="flex h-full w-full items-center justify-center bg-glow-soft p-2 text-center text-xs leading-tight">
                        {candidate.title || candidate.text.slice(0, 60)}
                      </span>
                    )}
                    {at !== undefined && (
                      <span className="absolute end-1.5 top-1.5 flex h-6 min-w-6 items-center justify-center rounded-full bg-ink px-1.5 text-xs font-semibold tabular-nums text-paper">
                        {at}
                      </span>
                    )}
                    {candidate.moves && <MovesMark kind={candidate.moves} label={candidate.moves === "live" ? t.shows.movement.live : t.shows.movement.video} />}
                  </button>
                  <button
                    type="button"
                    onClick={() => look(candidate.id)}
                    aria-label={t.shows.bigger}
                    title={t.shows.bigger}
                    className="absolute start-1.5 top-1.5 grid h-7 w-7 place-items-center rounded-full bg-black/55 text-white opacity-0 transition-opacity hover:bg-black/75 focus-visible:opacity-100 group-hover:opacity-100 [@media(pointer:coarse)]:opacity-100"
                  >
                    <ExpandIcon size={14} />
                  </button>
                  {candidate.date && <p className="mt-1 truncate text-[11px] text-faint">{candidate.date}</p>}
                </li>
              );
            })}
          </ul>
          </div>
        </section>
      </div>

      {/* Always in sight, docked at the bottom as in a film editor: saving, playing, the length toward
          the aim, and the film itself (each slide at the moment it comes), small or large frames. */}
      <div ref={dockRef} className="sticky bottom-24 z-20 rounded-[20px] bg-paper/95 px-3 py-3 shadow-[var(--shadow-lift)] ring-1 ring-line backdrop-blur md:bottom-4 md:px-4">
      <div className="flex flex-wrap items-center gap-x-3 gap-y-3">
        <button type="button" disabled={pending} onClick={() => save()} className="btn-primary rounded-full px-6 py-2.5 font-medium disabled:opacity-50">
          {t.shows.save}
        </button>
        <button
          type="button"
          disabled={pending || count === 0}
          onClick={() => save(() => router.push(`/shows/${show.id}/play`))}
          className="inline-flex items-center gap-2 rounded-full px-5 py-2.5 font-medium ring-1 ring-line hover:ring-ink/40 disabled:opacity-40"
        >
          <PlayIcon size={14} />
          {t.shows.play}
        </button>
        <button
          type="button"
          disabled={pending || count === 0}
          onClick={() => save(() => router.push(`/shows/${show.id}/video`))}
          className="hidden rounded-full px-5 py-2.5 font-medium ring-1 ring-line hover:ring-ink/40 disabled:opacity-40 sm:inline-block"
        >
          {t.shows.video}
        </button>
        <span className="text-sm" aria-live="polite">
          {state === "saved" ? (
            <span className="text-soft">{t.shows.saved}</span>
          ) : state === "error" ? (
            <span className="text-red-600">{t.common.error}</span>
          ) : dirty ? (
            <span className="inline-flex items-center gap-1.5 font-medium">
              <span className="h-2 w-2 rounded-full bg-glow" aria-hidden="true" />
              {t.shows.unsaved}
            </span>
          ) : null}
        </span>
        <span className="text-sm" aria-live="polite">
          {moved && (
            <button type="button" onClick={() => showMoved(moved.id)} className="text-soft underline-offset-2 hover:text-ink hover:underline">
              {t.shows.movedTo(moved.to)} · <span className="font-medium text-ink">{t.shows.movedShow}</span>
            </button>
          )}
        </span>
        <div className="ms-auto flex min-w-0 items-center gap-3">
          <div className="min-w-0 flex-1 text-end text-sm">
            <p className="truncate">
              <span className="font-semibold">{lengthText}</span>
              <span className="hidden text-soft sm:inline"> · {t.shows.slides(frames)}</span>
            </p>
            <p className="hidden truncate text-xs text-soft sm:block">{status}</p>
          </div>
          <div className="hidden h-1.5 w-24 shrink-0 overflow-hidden rounded-full bg-raised sm:block" aria-hidden="true">
            <div className="h-full rounded-full bg-glow transition-[width] duration-300" style={{ width: share }} />
          </div>
        </div>
      </div>
      {frames > 0 && (
        <div className="mt-2.5 border-t border-line pt-2">
          <div className="flex flex-wrap items-center gap-x-4 gap-y-1">
            <p className="me-auto hidden min-w-0 truncate text-xs text-soft md:block">{film && t.shows.film.help}</p>
            {film && (
              <button
                type="button"
                onClick={() => setFilmSize(big ? "small" : "big")}
                aria-pressed={big}
                className="hidden text-xs font-medium underline underline-offset-4 hover:no-underline md:inline"
              >
                {big ? t.shows.film.smaller : t.shows.film.bigger}
              </button>
            )}
            <button
              type="button"
              onClick={() => setFilmView(film ? "off" : "on")}
              aria-expanded={film}
              className="ms-auto text-xs font-medium underline underline-offset-4 hover:no-underline md:ms-0"
            >
              {film ? t.shows.film.hide : t.shows.film.show}
            </button>
          </div>
          {film && (
          <div ref={filmRef} role="region" aria-label={t.shows.film.label} tabIndex={0} className="mt-2 overflow-x-auto overscroll-x-contain rounded-[14px] bg-[#17140f] [scrollbar-width:thin]">
            <ol className="flex w-max gap-1.5 px-3 py-3 md:py-4" style={FILM_HOLES}>
              {timed.parts.map((part) => {
                if (part.kind !== "slide") {
                  const opening = part.kind === "title";
                  // The opening card as it will look: the main photo beside what was written, or alone.
                  const withPhoto = opening && work.openingPhoto && !!cover?.thumb;
                  // The closing card as it will look: its "with love".
                  const written = opening ? title.trim() || work.opening.trim() : t.shows.end;
                  return (
                    <li key={opening ? `title-${opener}-${withPhoto}` : part.kind} className={`${withPhoto && written ? frame.wide : frame.w} shrink-0`}>
                      <div className={`flex ${frame.h} items-center gap-1.5 overflow-hidden rounded-[4px] bg-white/10 text-white ${written ? "p-1.5" : ""} ${withPhoto ? "film-in" : ""}`}>
                        {withPhoto && (
                          // eslint-disable-next-line @next/next/no-img-element
                          <img src={cover?.thumb ?? ""} alt="" className={written ? `h-full ${frame.thumb} shrink-0 rounded-[3px] object-cover` : "h-full w-full object-contain"} />
                        )}
                        {written && (
                          <p dir="auto" className={`line-clamp-3 min-w-0 flex-1 text-center ${frame.text} font-semibold leading-tight`}>
                            {written}
                          </p>
                        )}
                      </div>
                      <p className="mt-1 truncate text-[10px] tabular-nums text-white/60">
                        {opening ? t.shows.film.opening : t.shows.film.end} · {clock(part.start)}
                      </p>
                    </li>
                  );
                }
                const again = part.index >= count;
                const slide = slides[again ? 0 : part.index];
                const card = slide && byId.get(slide.memoryId);
                if (!card) return null;
                const pinned = again || !!pinnedAs(card.id);
                const index = part.index;
                return (
                  <li
                    key={again ? `${card.id}:end` : card.id}
                    draggable={!pinned}
                    onDragStart={() => setDragging(index)}
                    onDragOver={(event) => {
                      if (pinned) return;
                      event.preventDefault();
                      if (dragging !== null && dragging !== index) {
                        move(dragging, index);
                        setDragging(index);
                      }
                    }}
                    onDragEnd={() => setDragging(null)}
                    className={`${frame.w} shrink-0 ${dragging === index ? "opacity-50" : ""}`}
                  >
                    <button
                      type="button"
                      onClick={() => look(card.id)}
                      aria-label={`${t.shows.bigger} · ${index + 1}`}
                      title={card.title || card.date || t.shows.bigger}
                      className={`relative block ${frame.h} w-full cursor-zoom-in overflow-hidden rounded-[4px] bg-white/10 ${again ? "film-in" : ""} ${peekAt === card.id ? "outline outline-2 outline-offset-2 outline-glow" : ""}`}
                    >
                      {card.thumb ? (
                        // eslint-disable-next-line @next/next/no-img-element
                        <img src={card.thumb} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover" />
                      ) : (
                        <span className="flex h-full w-full items-center justify-center text-white/70">
                          <QuoteIcon size={16} />
                        </span>
                      )}
                      <span className={`absolute start-1 top-1 rounded-full bg-black/65 font-semibold tabular-nums text-white px-1 text-[9px] leading-[14px] ${big ? "md:px-1.5 md:text-[11px] md:leading-[17px]" : ""}`} aria-hidden="true">
                        {index + 1}
                      </span>
                      {pinned && (
                        <span className={`film-in absolute end-1 top-1 grid place-items-center rounded-full bg-glow text-black/80 h-4 w-4 ${big ? "md:h-5 md:w-5" : ""}`} aria-hidden="true">
                          <PinIcon size={big ? 12 : 10} />
                        </span>
                      )}
                      {work.movement && card.moves && (
                        <MovesMark kind={card.moves} label={card.moves === "live" ? t.shows.movement.live : t.shows.movement.video} small />
                      )}
                    </button>
                    <p className="mt-1 text-[10px] tabular-nums text-white/60">{clock(part.start)}</p>
                  </li>
                );
              })}
            </ol>
          </div>
          )}
        </div>
      )}
      </div>

      {canDelete && (
        <div className="flex justify-end">
          <button
            type="button"
            onClick={() => {
              if (!window.confirm(t.shows.confirmDelete)) return;
              keep(null);
              start(() => deleteShow(show.id));
            }}
            className="text-sm text-faint hover:text-red-600"
          >
            {t.shows.deleteShow}
          </button>
        </div>
      )}

      {peek && (
        <SidePeek
          id={peek.id}
          ask={peek.n}
          labels={{ title: t.shows.bigger, close: t.common.close, full: t.upClose.fullPage, opening: t.common.opening }}
          onClose={() => {
            setPeek(null);
            setPeekAt(null);
          }}
          // In a new tab, so the slideshow being made stays as it is.
          onFull={(id) => window.open(`/m/${encodeURIComponent(id)}`, "_blank", "noopener")}
          onAt={setPeekAt}
          // Beside the photos to choose from: on the right in German and English, on the left in Hebrew.
          side="end"
        />
      )}
    </div>
  );
}
