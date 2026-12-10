"use client";

import { useRouter } from "next/navigation";
import { useCallback, useEffect, useRef, useState, useSyncExternalStore } from "react";
import type { Lang } from "@/lib/dates";
import { MESSAGES } from "@/lib/i18n/messages";
import { MOVE, movingFor, type Move } from "@/lib/show-movement";
import { GROW, growsIn, openingLength, openingOf, VIDEO } from "@/lib/show-video";
import { ownTitle } from "@/lib/show-title";

export type PlayerSlide = {
  id: string;
  kind: "photo" | "story";
  src: string | null;
  /** Its moving seconds, when movement is on: a Live photo's clip or a piece of a kept video. */
  move?: Move | null;
  title: string | null;
  words: string;
  date: string | null;
  people: string;
};

/**
 * A slideshow, full screen: an opening card with only what was written for it (lib/show-video.ts,
 * openingOf: its own title and words with the name and years, the main photo beside them; the main
 * photo alone, in the full height like the slides, when nothing was written; none at all without
 * either), the slides one after another with a soft fade (and a slow zoom if chosen: each photo
 * grows slowly from its top edge, as in the video, the opening photo too), and a closing card.
 * Controls appear when the mouse moves or the screen is touched: back, pause, next, full screen,
 * close. Keys: space, arrows, F, Esc.
 */
/** The screen's width to its height, for which photos grow (lib/show-video.ts, growsIn); a video frame's before it is known. */
const VIDEO_SHAPE = VIDEO.width / VIDEO.height;
/** The opening photo's key among the slides' shapes. */
const OPENING = "opening";
const screenShape = () => window.innerWidth / window.innerHeight;
const onResize = (change: () => void) => {
  window.addEventListener("resize", change);
  return () => window.removeEventListener("resize", change);
};

export function ShowPlayer({
  lang,
  backHref,
  title,
  name,
  span,
  seconds,
  showWords,
  showDates,
  motion,
  endCard = true,
  slides,
  opening = { words: null, photo: null },
}: {
  lang: Lang;
  backHref: string;
  title: string;
  name: string;
  span: string | null;
  seconds: number;
  showWords: boolean;
  showDates: boolean;
  motion: boolean;
  /** The closing card (the name and "with love") at the end; false: it stops on the last slide. */
  endCard?: boolean;
  slides: PlayerSlide[];
  /** The opening card's own words and photo (lib/player-slides.ts, showOpening). */
  opening?: { words: string | null; photo: string | null };
}) {
  const t = MESSAGES[lang];
  const router = useRouter();
  const root = useRef<HTMLDivElement>(null);
  const own = ownTitle(title);
  const kind = openingOf({ title: own, words: opening.words, photo: !!opening.photo });
  // -1: the opening card (when there is one); slides.length: the closing card (when there is one).
  const start = kind === "none" ? 0 : -1;
  const [index, setIndex] = useState(start);
  const [playing, setPlaying] = useState(true);
  const [controls, setControls] = useState(true);
  // The slide before keeps growing while it fades out, so it does not jump back to its size. Its
  // growth is named after the turn it began in: a slide that comes again grows again from the start.
  const [turn, setTurn] = useState<{ index: number; before: number | null; count: number }>({ index: start, before: null, count: 0 });
  if (turn.index !== index) setTurn({ index, before: turn.index, count: turn.count + 1 });
  // Each photo's shape once it has loaded, and the screen's: a photo wider than the screen does not grow.
  const [shapes, setShapes] = useState<Record<string, { width: number; height: number }>>({});
  const screen = useSyncExternalStore(onResize, screenShape, () => VIDEO_SHAPE);
  const noteShape = (id: string, image: HTMLImageElement | null) => {
    if (!image?.complete || !image.naturalWidth || shapes[id]) return;
    setShapes((known) => ({ ...known, [id]: { width: image.naturalWidth, height: image.naturalHeight } }));
  };
  const hideTimer = useRef<ReturnType<typeof setTimeout> | null>(null);
  // Where it stops: the closing card, or the last slide without it.
  const last = endCard ? slides.length : Math.max(start, slides.length - 1);
  const rtl = MESSAGES[lang].dir === "rtl";

  const go = useCallback((step: number) => setIndex((value) => Math.max(start, Math.min(last, value + step))), [last, start]);

  useEffect(() => {
    if (!playing || index >= last) return;
    const ms = (index === -1 ? openingLength(kind, !!opening.words, seconds) : seconds) * 1000;
    const timer = setTimeout(() => go(1), ms);
    return () => clearTimeout(timer);
  }, [index, playing, seconds, last, go, kind, opening.words]);

  const wake = useCallback(() => {
    setControls(true);
    if (hideTimer.current) clearTimeout(hideTimer.current);
    hideTimer.current = setTimeout(() => setControls(false), 2600);
  }, []);

  // The controls show at first, then step aside.
  useEffect(() => {
    hideTimer.current = setTimeout(() => setControls(false), 2600);
    return () => {
      if (hideTimer.current) clearTimeout(hideTimer.current);
    };
  }, [wake]);

  const fullscreen = useCallback(() => {
    if (document.fullscreenElement) void document.exitFullscreen();
    else void root.current?.requestFullscreen?.();
  }, []);

  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      wake();
      if (event.key === " ") {
        event.preventDefault();
        setPlaying((value) => !value);
      } else if (event.key === "ArrowRight") go(rtl ? -1 : 1);
      else if (event.key === "ArrowLeft") go(rtl ? 1 : -1);
      else if (event.key === "f" || event.key === "F") fullscreen();
      else if (event.key === "Escape" && !document.fullscreenElement) router.push(backHref);
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, rtl, fullscreen, wake, router, backHref]);

  return (
    <div
      ref={root}
      dir={t.dir}
      onMouseMove={wake}
      onTouchStart={wake}
      className="fixed inset-0 z-50 select-none overflow-hidden bg-[#0b0b0c] text-white"
    >
      {/* The opening card: the main photo whole (never cut), beside what was written, or on its own in
          the full height, growing slowly like the slides. */}
      {kind === "photo" && opening.photo && (
        <div className={`absolute inset-0 transition-opacity duration-1000 ${index === -1 ? "opacity-100" : "opacity-0"}`}>
          {/* eslint-disable-next-line @next/next/no-img-element */}
          <img
            src={opening.photo}
            alt=""
            ref={(image) => noteShape(OPENING, image)}
            onLoad={(event) => noteShape(OPENING, event.currentTarget)}
            className="absolute inset-0 h-full w-full object-contain"
            style={
              motion && (index === -1 || turn.before === -1) && (!shapes[OPENING] || growsIn(shapes[OPENING], { width: screen, height: 1 }))
                ? {
                    animation: `slow-grow-${(index === -1 ? turn.count : turn.count + 1) % 2} ${seconds + 1.5}s linear both`,
                    animationPlayState: playing ? "running" : "paused",
                    transformOrigin: "50% 0%",
                    ["--grow" as string]: String(1 + GROW),
                  }
                : undefined
            }
          />
        </div>
      )}
      {kind === "card" && (
      <div className={`absolute inset-0 flex items-center justify-center overflow-y-auto px-8 py-16 transition-opacity duration-1000 ${index === -1 ? "opacity-100" : "opacity-0"}`}>
        <div className={opening.photo ? "grid w-full max-w-6xl items-center gap-8 md:grid-cols-2 md:gap-14" : "contents"}>
          {opening.photo && (
            // eslint-disable-next-line @next/next/no-img-element
            <img src={opening.photo} alt="" className="mx-auto max-h-[40vh] w-auto max-w-full object-contain md:max-h-[72vh]" />
          )}
          <div className={`flex flex-col items-center text-center ${opening.photo ? "md:items-start md:text-start" : ""}`}>
            <p className="text-sm font-medium tracking-[0.2em] text-white/60 uppercase" dir="auto">{name}</p>
            {own && (
              <h1 className={`font-display mt-4 text-5xl leading-none ${opening.photo ? "md:text-7xl" : "md:text-8xl"}`} dir="auto">
                {own}
              </h1>
            )}
            {span && <p className="mt-6 text-lg tabular-nums text-white/70">{span}</p>}
            {opening.words && (
              <p className="words mt-8 max-w-2xl whitespace-pre-line text-xl leading-relaxed text-white/85 md:text-2xl" dir="auto">
                {opening.words}
              </p>
            )}
          </div>
        </div>
      </div>
      )}

      {slides.map((slide, n) => {
        const near = Math.abs(n - index) <= 1;
        const active = n === index;
        return (
          <div key={slide.id} className={`absolute inset-0 transition-opacity duration-1000 ${active ? "opacity-100" : "opacity-0"}`} aria-hidden={!active}>
            {slide.kind === "photo" && slide.src && near ? (
              <>
                {/* eslint-disable-next-line @next/next/no-img-element */}
                <img
                  src={slide.src}
                  alt=""
                  ref={(image) => noteShape(slide.id, image)}
                  onLoad={(event) => noteShape(slide.id, event.currentTarget)}
                  className="absolute inset-0 h-full w-full object-contain"
                  style={
                    // A slide that moves stands still afterwards, without the slow zoom; so does a photo wider than the screen.
                    motion && (active || n === turn.before) && !slide.move && (!shapes[slide.id] || growsIn(shapes[slide.id], { width: screen, height: 1 }))
                      ? {
                          animation: `slow-grow-${(active ? turn.count : turn.count + 1) % 2} ${seconds + 1.5}s linear both`,
                          animationPlayState: playing ? "running" : "paused",
                          transformOrigin: "50% 0%",
                          ["--grow" as string]: String(1 + GROW),
                        }
                      : undefined
                  }
                />
                {slide.move && <Moving move={slide.move} active={active} playing={playing} seconds={seconds} />}
              </>
            ) : slide.kind === "story" ? (
              <div className="absolute inset-0 flex items-center justify-center px-8">
                <div className="max-w-3xl text-center">
                  {slide.title && <h2 className="font-display text-4xl md:text-6xl" dir="auto">{slide.title}</h2>}
                  <p className="words mt-6 text-xl leading-relaxed text-white/85 md:text-2xl" dir="auto">{slide.words}</p>
                </div>
              </div>
            ) : null}
            {slide.kind === "photo" && (showWords || showDates) && (slide.words || slide.date) && (
              <div className="absolute inset-x-0 bottom-0 bg-gradient-to-t from-black/75 via-black/30 to-transparent px-6 pb-28 pt-24 md:px-16">
                {showWords && slide.words && (
                  <p className="words max-w-3xl text-2xl font-medium leading-snug md:text-3xl" dir="auto">{slide.words}</p>
                )}
                {(showDates && slide.date) || slide.people ? (
                  <p className="mt-3 text-sm font-medium text-white/70" dir="auto">
                    {[showDates ? slide.date : null, slide.people].filter(Boolean).join(" · ")}
                  </p>
                ) : null}
              </div>
            )}
          </div>
        );
      })}

      {/* The closing card, when chosen */}
      {endCard && (
        <div className={`absolute inset-0 flex flex-col items-center justify-center px-8 text-center transition-opacity duration-1000 ${index === slides.length ? "opacity-100" : "opacity-0"}`}>
          <span className="h-3 w-3 rounded-full bg-[#ffad33] shadow-[0_0_30px_8px_rgba(255,173,51,0.45)]" aria-hidden="true" />
          <p className="font-display mt-8 text-5xl md:text-7xl" dir="auto">{name}</p>
          <p className="mt-4 text-lg text-white/70">{t.shows.end}</p>
        </div>
      )}

      {/* Controls */}
      <div className={`absolute inset-x-0 top-0 flex items-center justify-between p-4 transition-opacity duration-300 ${controls ? "opacity-100" : "pointer-events-none opacity-0"}`}>
        <button type="button" onClick={() => router.push(backHref)} className="rounded-full bg-white/10 px-4 py-2 text-sm font-medium backdrop-blur hover:bg-white/20">
          {t.shows.close}
        </button>
        <span className="text-sm tabular-nums text-white/60">
          {Math.max(0, Math.min(index + 1, slides.length))} / {slides.length}
        </span>
      </div>
      <div className={`absolute inset-x-0 bottom-6 flex justify-center transition-opacity duration-300 ${controls ? "opacity-100" : "pointer-events-none opacity-0"}`}>
        <div className="flex items-center gap-1 rounded-full bg-white/10 p-1.5 backdrop-blur-md">
          <button type="button" onClick={() => go(-1)} aria-label={t.shows.previous} className="rounded-full px-4 py-2 hover:bg-white/15">
            {rtl ? "→" : "←"}
          </button>
          <button type="button" onClick={() => setPlaying((value) => !value)} className="min-w-24 rounded-full bg-white px-4 py-2 text-sm font-semibold text-black">
            {playing ? t.shows.pause : t.shows.resume}
          </button>
          <button type="button" onClick={() => go(1)} aria-label={t.shows.next} className="rounded-full px-4 py-2 hover:bg-white/15">
            {rtl ? "←" : "→"}
          </button>
          <button type="button" onClick={fullscreen} className="rounded-full px-4 py-2 text-sm hover:bg-white/15">
            {t.shows.fullscreen}
          </button>
        </div>
      </div>
    </div>
  );
}

/**
 * A slide's moving seconds over its still picture (lib/show-movement.ts): when the slide comes they
 * play once, without sound, then stop. A Live photo settles back into its photo; a video stays on
 * its last frame. Paused with the slideshow; anything that cannot play leaves the still picture.
 */
function Moving({ move, active, playing, seconds }: { move: Move; active: boolean; playing: boolean; seconds: number }) {
  const ref = useRef<HTMLVideoElement>(null);
  // Its piece played to its end this time its slide is on; each time the slide comes, it plays anew.
  const [stopped, setStopped] = useState(false);
  const [wasActive, setWasActive] = useState(active);
  if (active !== wasActive) {
    setWasActive(active);
    setStopped(false);
  }
  const [broken, setBroken] = useState(false);
  const moving = active && !stopped;

  // Its slide comes: from the start of its piece. It goes: paused there, for the next time.
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (!active) {
      video.pause();
      return;
    }
    try {
      video.currentTime = move.from;
    } catch {
      // Not loaded yet: it starts from the address's own start (#t=…).
    }
  }, [active, move.from]);

  // Plays while its slide is on and the slideshow runs; stops at the end of its piece.
  useEffect(() => {
    const video = ref.current;
    if (!video) return;
    if (!moving || !playing) {
      video.pause();
      return;
    }
    void video.play().catch(() => setBroken(true));
    const check = () => {
      const until = move.from + movingFor(move, seconds, Number.isFinite(video.duration) ? video.duration : null);
      if (video.currentTime >= until || video.ended) {
        video.pause();
        setStopped(true);
      }
    };
    video.addEventListener("timeupdate", check);
    video.addEventListener("ended", check);
    return () => {
      video.removeEventListener("timeupdate", check);
      video.removeEventListener("ended", check);
    };
  }, [moving, playing, move, seconds]);

  if (broken) return null;
  // A video's frame shows from the start (its piece's first frame over its own still); a Live
  // photo's clip only while it moves, so its photo shows before and after.
  const shown = move.kind === "video" ? true : moving;
  return (
    <video
      ref={ref}
      src={`${move.src}#t=${move.from}`}
      muted
      playsInline
      preload="auto"
      onError={() => setBroken(true)}
      aria-hidden="true"
      className="absolute inset-0 h-full w-full object-contain transition-opacity ease-out"
      style={{ opacity: shown ? 1 : 0, transitionDuration: `${MOVE.settle * 1000}ms` }}
    />
  );
}
