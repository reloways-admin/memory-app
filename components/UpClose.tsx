"use client";

import { useRouter } from "next/navigation";
import type { PrefetchKind } from "next/dist/client/components/router-reducer/router-reducer-types";
import { useCallback, useEffect, useLayoutEffect, useRef, useState, type ReactNode } from "react";
import { decadesBetween, shareOf } from "@/lib/up-close";
import { peekHref, peekMessage, type PeekMessage } from "@/lib/side-peek";
import { ChevronIcon, ExpandIcon, InfoIcon, QuoteIcon } from "./Icons";

/** Next's "full" prefetch (the whole page, not only its frame), as `<Link prefetch>` does. */
const FULL_PREFETCH = "full" as PrefetchKind;

/**
 * "Up close": the closest distance of the timeline (Life · Years · Months · Moments · Up close), one
 * memory with everything about it (app/m/[id]). Where you are stays at the top, the life's ruler at
 * the side and the distances at the bottom; the arrows on both sides of the photo, a sideways swipe
 * and ← → move through time, the next memory sliding in from the side it comes from (in Hebrew the
 * other way round). Out is one step back to Moments, at the same spot: −, Esc, a step in the pill,
 * or the phone's back.
 *
 * The timeline (components/TimeCanvas.tsx) opens it in place: the tapped photo grows into this one.
 * Back there, the timeline finds the memory again (sessionStorage "memory:anchor").
 *
 * On a phone a photo or video opens as in a phone's gallery: the whole picture on dark, the film
 * strip under it. A tap on the photo (or "Details") shows everything about it; another tap, the
 * picture alone again. Moving to the memories beside it keeps the choice (sessionStorage
 * "memory:info"); a memory opened from the timeline starts with the picture alone.
 *
 * Beside the timeline on a computer (`peek`, components/SidePeek.tsx) it is in a narrow panel: the
 * picture, the film strip and everything about it in one column, without the pill, the ruler or the
 * distances. It stays in the panel (`?peek=1`) while moving through time; out, Esc, and links that lead
 * out of the memory are sent to the page (lib/side-peek.ts).
 */

export type UpClosePeer = { id: string; kind: string; full: string | null; ratio: number; title: string | null; text: string; label: string | null };
export type UpCloseThumb = { id: string; kind: string; thumb: string | null; title: string | null };

export const ANCHOR_KEY = "memory:anchor";
export const OPENING_KEY = "memory:opening";
const FROM_KEY = "memory:from";
const INFO_KEY = "memory:info";
const ZOOM_COOKIE = "memory_zoom";
const GAP = 24;
/** How tall a video's own bar is (play, the time line): a swipe that starts on it is left to the video. */
export const VIDEO_BAR = 56;

type TransitionDoc = Document & { startViewTransition?: (update: () => Promise<void> | void) => { finished: Promise<void> } };
declare global {
  interface Window {
    /** Called once a newly opened page is on screen, to end the view transition that led there. */
    __upCloseShown?: () => void;
    __timelineShown?: () => void;
  }
}

const reducedMotion = () => window.matchMedia("(prefers-reduced-motion: reduce)").matches;
/** A phone or a small tablet: below the side-by-side layout (Tailwind's lg). */
const narrow = () => window.matchMedia("(max-width: 1023px)").matches;

function remember(id: string, level?: number) {
  try {
    const raw = window.sessionStorage.getItem(ANCHOR_KEY);
    const kept = raw ? (JSON.parse(raw) as { level?: number }).level : undefined;
    window.sessionStorage.setItem(ANCHOR_KEY, JSON.stringify({ id, level: level ?? kept ?? 3, at: Date.now() }));
  } catch {
    // No session storage: the timeline opens where it opens.
  }
}

export function UpClose({
  id,
  rtl,
  visual,
  crumbs,
  here,
  prev,
  next,
  strip,
  at,
  position,
  ruler,
  levels,
  labels,
  media,
  details,
  notice,
  zoomable = false,
  peek = false,
}: {
  id: string;
  rtl: boolean;
  /** One big picture (a photo or a video): it fills the frame, the arrows on its sides. */
  visual: boolean;
  /** The steps out, as in the pill: Life › 1979 › July. Each zooms out to its distance. */
  crumbs: { label: string; level: 0 | 1 | 2 | 3 }[];
  /** Where it is: "16 July 1979 · age 41". */
  here: string;
  prev: UpClosePeer | null;
  next: UpClosePeer | null;
  /** The memories around it in time, and where it stands among them. */
  strip: UpCloseThumb[];
  at: number;
  /** "12 of 58 · 16 July": where it stands in its day (or among the undated). */
  position: string | null;
  ruler: { from: number; to: number; year: number | null } | null;
  /** The five distances, the last one this. */
  levels: string[];
  labels: { earlier: string; later: string; zoomOut: string; zoomIn: string; film: string; toTimeline: string; rail: string; details: string; fullSize: string };
  media: ReactNode;
  details: ReactNode;
  /** Something to say before all else (it is hidden): above the photo on a phone, above a story or chat everywhere. */
  notice?: ReactNode;
  /** A photo, which opens full size to zoom (a video plays in place). */
  zoomable?: boolean;
  /** In the panel beside the timeline (see above). */
  peek?: boolean;
}) {
  const router = useRouter();
  const slideRef = useRef<HTMLDivElement>(null);
  const topRef = useRef<HTMLDivElement>(null);
  const filmRef = useRef<HTMLDivElement>(null);
  const drag = useRef<{ x: number; y: number; t: number; id: number; on: boolean; dx: number } | null>(null);
  const moving = useRef(false);
  const leaving = useRef(false);
  const [writing, setWriting] = useState(false);
  const [sticky, setSticky] = useState(false);
  const [hideBar, setHideBar] = useState(false);
  // On a phone: false, the picture alone as in a gallery; true, everything about it (see above).
  const [info, setInfo] = useState(peek);
  /** Its address: in the panel, the panel's form of the page. */
  const hrefOf = useCallback((target: string) => (peek ? peekHref(target) : `/m/${target}`), [peek]);
  const swiped = useRef(false);
  const pressedAt = useRef(0);
  const columnRef = useRef<HTMLDivElement>(null);
  /** With the details open on a phone: the page starts at the photo, its words right below it (not the bars above). */
  const toPhoto = useCallback(() => {
    requestAnimationFrame(() => {
      const el = columnRef.current;
      if (el && narrow()) window.scrollTo({ top: Math.max(0, el.getBoundingClientRect().top + window.scrollY - 64) });
    });
  }, []);

  // Opened from the timeline: the picture alone. Moved here from the one beside it: as it was there.
  useLayoutEffect(() => {
    // In the panel everything about it shows, always.
    if (peek) return;
    try {
      if (window.sessionStorage.getItem(OPENING_KEY)) window.sessionStorage.removeItem(INFO_KEY);
      else if (window.sessionStorage.getItem(INFO_KEY)) {
        // eslint-disable-next-line react-hooks/set-state-in-effect
        setInfo(true);
        toPhoto();
      }
    } catch {
      // Without session storage every memory opens with the picture alone.
    }
  }, [id, toPhoto, peek]);

  const gallery = visual && !info;
  const showInfo = useCallback((on: boolean) => {
    setInfo(on);
    try {
      if (on) window.sessionStorage.setItem(INFO_KEY, "1");
      else window.sessionStorage.removeItem(INFO_KEY);
    } catch {
      // Kept for this memory only.
    }
    if (on) toPhoto();
    else window.scrollTo({ top: 0 });
  }, [toPhoto]);

  // The picture alone fills a phone's screen: the page behind it doesn't scroll.
  useEffect(() => {
    if (peek || !visual || info || !narrow()) return;
    const root = document.documentElement;
    const before = root.style.overflow;
    root.style.overflow = "hidden";
    return () => {
      root.style.overflow = before;
    };
  }, [visual, info, peek]);

  // Shown: end the transition that led here, and remember where we are for the way back.
  useEffect(() => {
    // In the panel: the page is told which memory is on show (to mark it on the timeline); the way back is the page's.
    if (peek) {
      window.parent.postMessage({ type: "peek-at", id } satisfies PeekMessage, window.location.origin);
      return;
    }
    const done = window.__upCloseShown;
    window.__upCloseShown = undefined;
    if (done) {
      // The opening animation holds the screen until this says the page is here. Not in requestAnimationFrame:
      // the browser runs none while the animation holds the screen, so it waited for its 1.6 s timer every time.
      // The photo gets a moment (at most 250 ms) to be ready, so it grows into a picture, not an empty frame.
      const photo = document.querySelector<HTMLElement>('[style*="open-media"]')?.querySelector("img");
      let ended = false;
      const end = () => {
        if (ended) return;
        ended = true;
        done();
      };
      if (photo && !photo.complete) void photo.decode().catch(() => {}).then(end);
      else end();
      window.setTimeout(end, 250);
    }
    try {
      if (window.sessionStorage.getItem(OPENING_KEY)) {
        window.sessionStorage.removeItem(OPENING_KEY);
        window.sessionStorage.setItem(FROM_KEY, String(window.history.length));
      }
    } catch {
      // Without session storage, out goes to the timeline's start.
    }
    remember(id);
  }, [id, peek]);

  // The memories on each side are fetched ahead in full (words, date, people, comments), so moving to
  // one shows it at once instead of waiting for its page. Kept a few minutes; a change made here clears it.
  useEffect(() => {
    if (prev) router.prefetch(hrefOf(prev.id), { kind: FULL_PREFETCH });
    if (next) router.prefetch(hrefOf(next.id), { kind: FULL_PREFETCH });
  }, [router, prev, next, hrefOf]);

  // The film strip shows this one in its middle.
  useLayoutEffect(() => {
    const film = filmRef.current;
    const current = film?.querySelector<HTMLElement>("[aria-current]");
    if (!film || !current) return;
    film.scrollLeft += current.getBoundingClientRect().left - film.getBoundingClientRect().left - (film.clientWidth - current.offsetWidth) / 2;
  }, [id]);

  // While writing (a comment, a field), the swipe and the arrows rest.
  useEffect(() => {
    const check = () => {
      const el = document.activeElement as HTMLElement | null;
      setWriting(!!el && (el.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(el.tagName)));
    };
    const later = () => window.setTimeout(check, 0);
    document.addEventListener("focusin", check);
    document.addEventListener("focusout", later);
    return () => {
      document.removeEventListener("focusin", check);
      document.removeEventListener("focusout", later);
    };
  }, []);

  // Scrolling: once the pill has gone up, the date stays at the top with the arrows beside it; on a
  // phone the distances step aside while scrolling down and come back on the way up.
  useEffect(() => {
    let last = window.scrollY;
    let frame = 0;
    const update = () => {
      frame = 0;
      const y = window.scrollY;
      const top = topRef.current?.getBoundingClientRect().bottom ?? 0;
      setSticky(top < 60);
      if (y > last + 8 && y > 140) setHideBar(true);
      else if (y < last - 8 || y < 140) setHideBar(false);
      last = y;
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
    };
  }, []);

  /** One distance out (or further), to the timeline at this memory. */
  const out = useCallback(
    (level: number) => {
      // In the panel: out closes the panel; the timeline is already there beside it.
      if (peek) return void window.parent.postMessage({ type: "peek-close" } satisfies PeekMessage, window.location.origin);
      if (leaving.current) return;
      leaving.current = true;
      document.cookie = `${ZOOM_COOKIE}=${level}; path=/; max-age=31536000; samesite=lax`;
      remember(id, level);
      let back = false;
      try {
        back = window.sessionStorage.getItem(FROM_KEY) === String(window.history.length);
        window.sessionStorage.removeItem(FROM_KEY);
      } catch {
        back = false;
      }
      const leave = () => (back ? router.back() : router.push("/", { scroll: false }));
      document.documentElement.dataset.vt = "1";
      const doc = document as TransitionDoc;
      if (!doc.startViewTransition || reducedMotion()) return void leave();
      doc.startViewTransition(
        () =>
          new Promise<void>((resolve) => {
            window.__timelineShown = resolve;
            leave();
            window.setTimeout(resolve, 1600);
          }),
      );
    },
    [id, router, peek],
  );

  const shift = (px: number, ms = 0) => {
    const el = slideRef.current;
    if (!el) return;
    el.style.transition = ms ? `transform ${ms}ms cubic-bezier(.2,.8,.2,1)` : "none";
    el.style.transform = px ? `translate3d(${px}px,0,0)` : "";
  };
  const beside = (dir: 1 | -1) => (dir === 1 ? next : prev);
  // Later in time lies to the right (in Hebrew, to the left): it comes in from that side.
  const physical = (dir: 1 | -1) => ((dir === 1) !== rtl ? -1 : 1);

  /** To another memory, the strip's or the one beside: it slides in, and the address follows. */
  const goTo = useCallback(
    (target: string, slide: 0 | 1 | -1, ms = 280) => {
      if (moving.current || leaving.current) return;
      moving.current = true;
      if (!peek) remember(target);
      document.documentElement.dataset.vt = "1";
      const width = slideRef.current?.offsetWidth ?? 0;
      const move = () => router.replace(hrefOf(target));
      if (!slide || !width || reducedMotion()) return void move();
      shift(physical(slide) * (width + GAP), ms);
      window.setTimeout(move, ms);
    },
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [router, rtl, peek, hrefOf],
  );
  const go = useCallback(
    (dir: 1 | -1, ms?: number) => {
      const target = dir === 1 ? next : prev;
      if (target && !writing) goTo(target.id, dir, ms);
    },
    [next, prev, writing, goTo],
  );

  // Keys: ← → through time (in Hebrew the other way round), Esc and − out to Moments.
  useEffect(() => {
    const onKey = (e: KeyboardEvent) => {
      const target = e.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if (e.metaKey || e.ctrlKey || e.altKey) return;
      if (e.key === "ArrowRight") go(rtl ? -1 : 1);
      else if (e.key === "ArrowLeft") go(rtl ? 1 : -1);
      else if (e.key === "Escape" || e.key === "-" || e.key === "_") out(3);
      else return;
      e.preventDefault();
    };
    window.addEventListener("keydown", onKey);
    return () => window.removeEventListener("keydown", onKey);
  }, [go, out, rtl]);

  // In the panel beside the timeline: ← → pressed on the page move here too.
  const goKey = useRef<(key: string) => void>(() => {});
  useEffect(() => {
    goKey.current = (key) => (key === "ArrowRight" ? go(rtl ? -1 : 1) : key === "ArrowLeft" ? go(rtl ? 1 : -1) : undefined);
  });
  // In the panel: another memory stays in the panel; a link that leads out of the memory (a person, a
  // place, editing) opens on the page, and the panel closes; a link to another site, in a new tab.
  useEffect(() => {
    if (!peek) return;
    const origin = window.location.origin;
    const tell = (message: PeekMessage) => window.parent.postMessage(message, origin);
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      const url = new URL(link.href, window.location.href);
      // Before the link's own handling (a step on this page inside the panel).
      event.preventDefault();
      event.stopPropagation();
      if (url.origin !== origin) return void window.open(url.href, "_blank", "noopener");
      const memory = /^\/m\/([^/]+)$/.exec(url.pathname);
      if (memory) router.replace(peekHref(decodeURIComponent(memory[1])));
      else tell({ type: "peek-go", href: url.pathname + url.search + url.hash });
    };
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== origin || event.source !== window.parent) return;
      const message = peekMessage(event.data);
      if (message?.type === "peek-open") router.replace(peekHref(message.id));
      else if (message?.type === "peek-key") goKey.current(message.key);
    };
    window.addEventListener("click", onClick, true);
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("message", onMessage);
      // Taken somewhere other than a memory or a note (after deleting this one, say): the page goes there instead.
      window.setTimeout(() => {
        if (!/^\/(m|notes)\/[^/]+$/.test(window.location.pathname)) tell({ type: "peek-go", href: window.location.pathname + window.location.search });
      }, 0);
    };
  }, [peek, router]);

  // A sideways swipe moves through time, following the finger; up and down scrolls the page.
  const swipeStart = (e: React.PointerEvent<HTMLDivElement>) => {
    if ((e.pointerType === "mouse" && e.button !== 0) || moving.current || writing) return;
    const target = e.target as HTMLElement;
    if (target.closest("[data-noswipe], textarea, input, select, iframe")) return;
    // On a video too; its bar at the bottom (play, the time line, full screen) stays the video's own.
    const video = target.closest("video");
    if (video && e.clientY > video.getBoundingClientRect().bottom - VIDEO_BAR) return;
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
        // Not a pointer the browser still tracks.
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
    // The click that may follow a swipe neither opens the photo nor shows its details.
    swiped.current = true;
    window.setTimeout(() => (swiped.current = false), 400);
    const width = slideRef.current?.offsetWidth ?? 1;
    const speed = Math.abs(d.dx) / Math.max(1, performance.now() - d.t);
    const dir: 1 | -1 = d.dx < 0 !== rtl ? 1 : -1;
    if (beside(dir) && (Math.abs(d.dx) > width * 0.2 || speed > 0.45)) go(dir, 220);
    else shift(0, 240);
  };
  /**
   * A tap on the photo: on a phone it shows everything about it, or the picture alone again;
   * on a computer (and from the keyboard) it opens the photo full size, as before.
   */
  const tap = (e: React.MouseEvent<HTMLDivElement>) => {
    if (swiped.current) {
      swiped.current = false;
      e.preventDefault();
      e.stopPropagation();
      return;
    }
    if (!visual || e.detail === 0 || !narrow() || peek) return;
    const target = e.target as HTMLElement;
    // Only a tap on the picture itself: the arrows on its sides move, a video's own taps, LIVE and a
    // long press (it plays LIVE) stay theirs.
    if (!slideRef.current?.contains(target)) return;
    if (target.closest("video, iframe, [aria-pressed], [data-noswipe], [data-video-layer]") || performance.now() - pressedAt.current > 450) return;
    e.preventDefault();
    e.stopPropagation();
    showInfo(!info);
  };
  /** The photo full size, to zoom, save or share (components/PhotoViewer.tsx). */
  const openFull = () => slideRef.current?.querySelector<HTMLButtonElement>("button[aria-label]:not([aria-pressed])")?.click();

  const swipe = {
    onPointerDownCapture: () => (pressedAt.current = performance.now()),
    onClickCapture: tap,
    onPointerDown: swipeStart,
    onPointerMove: swipeMove,
    onPointerUp: swipeEnd,
    onPointerCancel: swipeEnd,
    onDragStart: (e: React.DragEvent) => e.preventDefault(),
    style: { touchAction: "pan-y" as const },
  };

  const pill = (
    <nav aria-label={here} className="glass flex max-w-full items-center gap-1.5 overflow-hidden rounded-full px-3.5 py-1.5 text-[13px] shadow-[var(--shadow)] ring-1 ring-line/70">
      {crumbs.map((crumb, index) => (
        // On a phone the first step (Life) gives way when there are others: the timeline zooms out to it.
        <span key={`${crumb.level}-${crumb.label}`} className={`shrink-0 items-center gap-1.5 ${index === 0 && crumbs.length > 1 ? "hidden sm:flex" : "flex"}`}>
          <button type="button" onClick={() => out(crumb.level)} className="text-soft hover:text-ink">
            {crumb.label}
          </button>
          <ChevronIcon size={12} className="text-faint" />
        </span>
      ))}
      <span className="truncate font-semibold">{here}</span>
    </nav>
  );

  const arrow = (dir: 1 | -1, className: string, size = 44) => {
    const target = beside(dir);
    return (
      <button
        type="button"
        onClick={() => go(dir)}
        disabled={!target || writing}
        aria-label={dir === 1 ? labels.later : labels.earlier}
        title={dir === 1 ? labels.later : labels.earlier}
        style={{ width: size, height: size }}
        className={`grid place-items-center rounded-full bg-card/90 text-ink shadow-[var(--shadow)] ring-1 ring-line/70 backdrop-blur-md transition-opacity hover:bg-card disabled:pointer-events-none disabled:opacity-0 ${writing && target ? "!opacity-30" : ""} ${className}`}
      >
        <ChevronIcon dir={dir === 1 ? "forward" : "back"} size={size > 40 ? 20 : 17} />
      </button>
    );
  };

  const film =
    strip.length > 1 ? (
      <div className="mt-3 flex items-center gap-3">
        <div ref={filmRef} aria-label={labels.film} className="no-scrollbar flex min-w-0 flex-1 items-center gap-1.5 overflow-x-auto py-1">
          {strip.map((thumb, index) => {
            const current = index === at;
            return (
              <button
                key={thumb.id}
                type="button"
                aria-current={current ? "true" : undefined}
                aria-label={thumb.title ?? undefined}
                onClick={() => !current && goTo(thumb.id, Math.abs(index - at) === 1 ? (index > at ? 1 : -1) : 0)}
                className={`relative shrink-0 overflow-hidden rounded-[9px] bg-print ${current ? "h-14 w-14 ring-[3px] ring-glow" : "h-11 w-11 opacity-75 hover:opacity-100"}`}
              >
                {thumb.thumb ? (
                  // eslint-disable-next-line @next/next/no-img-element
                  <img src={thumb.thumb} alt="" loading="lazy" draggable={false} className="h-full w-full object-cover" />
                ) : (
                  <span className="grid h-full w-full place-items-center bg-glow-soft text-glow">
                    <QuoteIcon size={14} />
                  </span>
                )}
              </button>
            );
          })}
        </div>
        {position && <span className="shrink-0 text-xs tabular-nums text-soft">{position}</span>}
      </div>
    ) : position ? (
      <p className="mt-3 text-xs tabular-nums text-soft">{position}</p>
    ) : null;

  // In the panel beside the timeline: one column, the date above it (see above).
  if (peek)
    return (
      <div className="px-4 pb-16 pt-4">
        {/* The site's bars belong to the page around the panel; scrolling to its end does not move that page. */}
        <style>{"[data-chrome]{display:none!important}[data-shell]{padding-bottom:0!important}html{overscroll-behavior:contain}"}</style>
        <p className="mb-3 text-[13px] font-semibold text-soft">{here}</p>
        {notice && <div className="mb-4">{notice}</div>}
        {visual ? (
          <>
            <div className="relative h-[min(58dvh,560px)] overflow-hidden rounded-[18px] bg-print" {...swipe}>
              <div ref={slideRef} className="relative h-full w-full">
                {prev && <Peek peer={prev} side={rtl ? 1 : -1} />}
                {next && <Peek peer={next} side={rtl ? -1 : 1} />}
                <div className="flex h-full w-full items-center justify-center">{media}</div>
              </div>
              {arrow(-1, "absolute start-3 top-1/2 -translate-y-1/2", 40)}
              {arrow(1, "absolute end-3 top-1/2 -translate-y-1/2", 40)}
            </div>
            {film}
            <div className="mt-7 space-y-7">{details}</div>
          </>
        ) : (
          <>
            <div className="overflow-x-clip" {...swipe}>
              <div ref={slideRef} className="relative">
                {prev && <Peek peer={prev} side={rtl ? 1 : -1} />}
                {next && <Peek peer={next} side={rtl ? -1 : 1} />}
                {media}
              </div>
            </div>
            <div className="mt-4 flex items-center justify-between gap-3">
              <DayButton dir={-1} peer={prev} label={labels.earlier} disabled={writing} onClick={() => go(-1)} />
              <DayButton dir={1} peer={next} label={labels.later} disabled={writing} onClick={() => go(1)} />
            </div>
            {position && <p className="mt-3 text-xs tabular-nums text-soft">{position}</p>}
            <div className="mt-8 space-y-7">{details}</div>
          </>
        )}
      </div>
    );

  return (
    // On a computer the page keeps room on both sides for the arrows (sides, below), also on a narrow window.
    <div className="relative mx-auto max-w-6xl px-4 pb-48 md:px-8 md:pe-20 lg:ps-[max(2rem,calc(5.375rem_-_max(0px,(100%_-_72rem)/2)))] lg:pe-[max(5rem,calc(9.375rem_-_max(0px,(100%_-_72rem)/2)))] min-[1120px]:pb-28">
      <div ref={topRef} className="flex justify-center pt-4">
        {pill}
      </div>

      {/* Once the page scrolls: the date at the top, the arrows on both sides of it. */}
      <div
        aria-hidden={!sticky}
        className={`fixed inset-x-0 top-14 z-20 border-b border-line/50 bg-paper/95 backdrop-blur-xl transition-[opacity,transform] duration-200 ${sticky ? "opacity-100" : "pointer-events-none -translate-y-2 opacity-0"}`}
      >
        <div className="mx-auto flex max-w-3xl items-center justify-between gap-2 px-3 py-2">
          {arrow(-1, "", 36)}
          <div className="flex min-w-0 justify-center">{pill}</div>
          {arrow(1, "", 36)}
        </div>
      </div>

      {notice && <div className={visual ? "mt-4 lg:hidden" : "mx-auto mt-4 max-w-[680px]"}>{notice}</div>}

      {visual ? (
        <div className="mt-4 grid gap-8 lg:grid-cols-[minmax(0,1.55fr)_minmax(0,1fr)]">
          {/* On a phone, the picture alone fills the screen on dark, as in a gallery (max-lg: only). */}
          <div ref={columnRef} className={`min-w-0 ${gallery ? "max-lg:fixed max-lg:inset-0 max-lg:z-[60] max-lg:flex max-lg:flex-col max-lg:bg-black" : ""}`}>
            {gallery && (
              <div className="flex items-center gap-1 px-2 pb-1 pt-[max(env(safe-area-inset-top),0.5rem)] text-white lg:hidden">
                <button type="button" onClick={() => out(3)} aria-label={labels.toTimeline} title={labels.toTimeline} className="grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-white/10">
                  <ChevronIcon dir="back" size={22} />
                </button>
                <p className="min-w-0 flex-1 truncate text-center text-sm font-semibold">{here}</p>
                {zoomable && (
                  <button type="button" onClick={openFull} aria-label={labels.fullSize} title={labels.fullSize} className="grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-white/10">
                    <ExpandIcon size={20} />
                  </button>
                )}
                <button type="button" onClick={() => showInfo(true)} aria-label={labels.details} title={labels.details} className="grid h-11 w-11 shrink-0 place-items-center rounded-full hover:bg-white/10">
                  <InfoIcon size={22} />
                </button>
              </div>
            )}
            <div
              className={`relative overflow-hidden rounded-[18px] bg-print lg:h-[min(70dvh,620px)] ${
                gallery ? "h-[min(64dvh,600px)] max-lg:h-auto max-lg:min-h-0 max-lg:flex-1 max-lg:rounded-none max-lg:bg-black" : "h-[min(64dvh,600px)] max-lg:h-[42dvh]"
              }`}
              {...swipe}
            >
              <div ref={slideRef} className="relative h-full w-full">
                {prev && <Peek peer={prev} side={rtl ? 1 : -1} />}
                {next && <Peek peer={next} side={rtl ? -1 : 1} />}
                <div className="flex h-full w-full items-center justify-center">{media}</div>
              </div>
              {/* On the photo's sides; on a computer they stand at the page's edges (sides, below). */}
              {arrow(-1, "absolute start-3 top-1/2 -translate-y-1/2 lg:hidden")}
              {arrow(1, "absolute end-3 top-1/2 -translate-y-1/2 lg:hidden")}
            </div>
            <div className={gallery ? "max-lg:px-3 max-lg:pb-[max(env(safe-area-inset-bottom),0.75rem)]" : ""}>{film}</div>
          </div>
          <div className={`min-w-0 space-y-7 ${gallery ? "max-lg:hidden" : ""}`}>{details}</div>
        </div>
      ) : (
        <div className="mx-auto mt-4 max-w-[680px]">
          <div className="overflow-x-clip" {...swipe}>
            <div ref={slideRef} className="relative">
              {prev && <Peek peer={prev} side={rtl ? 1 : -1} />}
              {next && <Peek peer={next} side={rtl ? -1 : 1} />}
              {media}
            </div>
          </div>
          {/* On a phone the arrows sit under it, with the day each leads to. */}
          <div className="mt-4 flex items-center justify-between gap-3 lg:hidden">
            <DayButton dir={-1} peer={prev} label={labels.earlier} disabled={writing} onClick={() => go(-1)} />
            <DayButton dir={1} peer={next} label={labels.later} disabled={writing} onClick={() => go(1)} />
          </div>
          {position && <p className="mt-3 text-xs tabular-nums text-soft">{position}</p>}
          <div className="mt-8 space-y-7">{details}</div>
        </div>
      )}

      {/*
        On a computer the arrows stand in one place for every memory, photo, story or chat: in the
        middle of the screen, just outside the page's edges (the room kept for them above), each with
        the day it leads to. A fixed width, so a longer or shorter day doesn't move them.
      */}
      <div className="pointer-events-none fixed inset-x-0 top-1/2 z-10 hidden -translate-y-1/2 lg:block">
        <div className="pointer-events-auto absolute start-[max(0.5rem,calc((100%_-_72rem)/2_-_4.5rem))] top-0 flex w-24 flex-col items-center gap-1.5">
          {arrow(-1, "")}
          {prev?.label && <span className="line-clamp-2 text-center text-xs text-soft">{prev.label}</span>}
        </div>
        <div className="pointer-events-auto absolute end-[max(4.5rem,calc((100%_-_72rem)/2_-_1.5rem))] top-0 flex w-24 flex-col items-center gap-1.5">
          {arrow(1, "")}
          {next?.label && <span className="line-clamp-2 text-center text-xs text-soft">{next.label}</span>}
        </div>
      </div>

      {/* The life: a light on this memory's year (an empty ring when it has none). A tap goes out to the years. */}
      {ruler && (
        <button
          type="button"
          onClick={() => out(1)}
          aria-label={labels.rail}
          className="fixed bottom-[124px] end-0 top-[84px] z-10 w-3 md:w-16 min-[1120px]:bottom-10"
        >
          <span className="absolute inset-y-0 end-[5px] w-px bg-gradient-to-b from-line via-faint/50 to-glow md:end-6" />
          {decadesBetween(ruler.from, ruler.to).map((decade) => (
            <span
              key={decade}
              className="absolute end-9 hidden -translate-y-1/2 text-[11px] font-medium tabular-nums text-faint md:block"
              style={{ top: `${shareOf(decade, ruler.from, ruler.to) * 100}%` }}
            >
              {decade}
            </span>
          ))}
          {ruler.year !== null ? (
            <span
              className="absolute end-px h-2.5 w-2.5 -translate-y-1/2 rounded-full bg-glow shadow-[0_0_10px_2px_var(--glow)] md:end-[19px] md:h-3.5 md:w-3.5"
              style={{ top: `${shareOf(ruler.year, ruler.from, ruler.to) * 100}%` }}
            />
          ) : (
            <span className="absolute bottom-0 end-px h-2.5 w-2.5 translate-y-1/2 rounded-full ring-2 ring-glow md:end-[19px] md:h-3.5 md:w-3.5" />
          )}
        </button>
      )}

      {/* The distances: this is the closest. On a phone they step aside while scrolling down. */}
      <div
        className={`safe-bottom fixed bottom-[92px] left-1/2 z-30 -translate-x-1/2 transition-[opacity,transform] duration-300 min-[1120px]:bottom-6 ${
          hideBar ? "max-md:pointer-events-none max-md:translate-y-6 max-md:opacity-0" : ""
        }`}
      >
        <div className="glass flex items-center gap-0.5 rounded-full p-1 shadow-[var(--shadow-lift)] ring-1 ring-line/70">
          <button
            type="button"
            aria-label={labels.zoomOut}
            onClick={() => out(3)}
            className="grid h-9 w-9 place-items-center rounded-full text-lg font-medium text-ink hover:bg-raised"
          >
            −
          </button>
          {levels.map((name, index) => (
            <button
              key={name}
              type="button"
              aria-pressed={index === 4}
              onClick={() => index < 4 && out(index)}
              className={`whitespace-nowrap rounded-full px-2.5 py-1.5 text-[13px] font-medium transition-colors md:px-3.5 ${index < 2 ? "hidden md:block" : ""} ${
                index === 4 ? "bg-ink text-paper" : "text-soft hover:text-ink"
              }`}
            >
              {name}
            </button>
          ))}
          <button type="button" aria-label={labels.zoomIn} disabled className="grid h-9 w-9 place-items-center rounded-full text-lg font-medium text-ink disabled:opacity-30">
            +
          </button>
        </div>
      </div>
    </div>
  );
}

/** The memory beside this one, just outside the frame: a finger brings it in. */
function Peek({ peer, side }: { peer: UpClosePeer; side: 1 | -1 }) {
  const picture = peer.kind === "photo" || peer.kind === "video" ? peer.full : null;
  return (
    <div
      aria-hidden="true"
      className="pointer-events-none absolute inset-0 flex items-center justify-center"
      style={{ transform: `translateX(calc(${side * 100}% + ${side * GAP}px))` }}
    >
      {picture ? (
        // eslint-disable-next-line @next/next/no-img-element
        <img src={picture} alt="" draggable={false} style={{ aspectRatio: String(peer.ratio) }} className="max-h-full max-w-full object-contain" />
      ) : (
        <div className="w-full rounded-[22px] bg-card p-7 ring-1 ring-line">
          <QuoteIcon size={22} className="mb-3 text-glow" />
          {peer.title && <p dir="auto" className="mb-2 text-xl font-semibold leading-snug tracking-tight">{peer.title}</p>}
          {peer.text && <p dir="auto" className="words line-clamp-6 text-[15px] leading-relaxed text-ink/85">{peer.text}</p>}
        </div>
      )}
    </div>
  );
}

/** Earlier / later under a memory without one big picture, with the day it leads to. */
function DayButton({ dir, peer, label, disabled, onClick }: { dir: 1 | -1; peer: UpClosePeer | null; label: string; disabled: boolean; onClick: () => void }) {
  if (!peer) return <span />;
  return (
    <button
      type="button"
      onClick={onClick}
      disabled={disabled}
      aria-label={label}
      className="inline-flex items-center gap-1.5 rounded-full bg-card px-3.5 py-2 text-sm text-soft ring-1 ring-line hover:text-ink disabled:opacity-40"
    >
      {dir === -1 && <ChevronIcon dir="back" size={16} />}
      <span>{peer.label ?? label}</span>
      {dir === 1 && <ChevronIcon size={16} />}
    </button>
  );
}
