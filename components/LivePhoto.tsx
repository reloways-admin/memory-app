"use client";

import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from "react";
import { canHover } from "./HoverLive";

/**
 * A photo, and when it was a Live Photo, its few moving seconds (lib/import/live-pairs.ts): as on
 * an iPhone, pressing and holding the photo plays them in its place, with sound, and letting go
 * stops them; tapping LIVE (▶) plays them once. `playOnce`: they also play once by themselves,
 * silently, when the photo appears, as a phone's gallery does, so everyone sees it moves (not
 * when the reader asked for less motion, or to save data). Without a clip it is just the photo.
 *
 * The clip is fetched whole on the first play (a few megabytes): Safari plays a file fetched that
 * way even though app/media sends it in one piece. The photo is the video's poster, so nothing
 * jumps while it starts, and the photo simply stays if the browser cannot play the clip.
 */
export function LivePhoto({
  src,
  clip,
  alt,
  className,
  style,
  width,
  height,
  href,
  onOpen,
  openLabel,
  openClassName = "block",
  label,
  badgeClassName = "start-3 top-3",
  playOnce = false,
}: {
  src: string;
  clip: string | null;
  alt: string;
  className?: string;
  style?: CSSProperties;
  width?: number;
  height?: number;
  /** The photo opens this when tapped (the original, in a new tab). */
  href?: string;
  /** Or a tap does this instead (components/PhotoViewer.tsx: the photo full screen, on the same page). */
  onOpen?: () => void;
  /** What that tap does, for screen readers ("Open full size"). */
  openLabel?: string;
  /** The tappable box around the photo ("block"; over the timeline it fills its place, so the photo's max-h-full holds). */
  openClassName?: string;
  /** What LIVE does, for screen readers ("Play the moving photo"). */
  label: string;
  /** Where LIVE sits in the nearest positioned box around the photo. */
  badgeClassName?: string;
  /** Play the clip once, silently, when the photo appears (Up close). */
  playOnce?: boolean;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const url = useRef<string | null>(null);
  // The photo's size on the screen when the clip starts: the clip takes exactly its place.
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const failed = useRef(false);
  const press = useRef<{ timer: number; x: number; y: number; held: boolean } | null>(null);
  const justHeld = useRef(false);
  // Where a press began: a swipe (to the next memory) that ends on the photo does not open it.
  const pressedAt = useRef<{ x: number; y: number } | null>(null);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);
  // On a computer the mouse resting on the photo plays it once; again only after the mouse has left it.
  const hoverArmed = useRef(true);
  function hoverPlay() {
    if (!clip || playing || !hoverArmed.current || !canHover()) return;
    hoverArmed.current = false;
    void play(true);
    const rearm = (event: globalThis.MouseEvent) => {
      const rect = (image.current?.style.display === "none" ? video.current : image.current)?.getBoundingClientRect();
      if (rect && (event.clientX < rect.left || event.clientX > rect.right || event.clientY < rect.top || event.clientY > rect.bottom)) {
        hoverArmed.current = true;
        window.removeEventListener("mousemove", rearm);
      }
    };
    window.addEventListener("mousemove", rearm);
  }

  useEffect(
    () => () => {
      if (press.current) window.clearTimeout(press.current.timer);
      if (url.current) URL.revokeObjectURL(url.current);
    },
    [],
  );

  // Once, silently, a moment after the photo appears (see above).
  useEffect(() => {
    if (!playOnce || !clip) return;
    const saveData = (navigator as Navigator & { connection?: { saveData?: boolean } }).connection?.saveData;
    if (saveData || window.matchMedia("(prefers-reduced-motion: reduce)").matches) return;
    const timer = window.setTimeout(() => void play(true), 500);
    return () => window.clearTimeout(timer);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [playOnce, clip]);

  async function play(quiet = false) {
    const element = video.current;
    if (!clip || !element || failed.current) return;
    if (!url.current) {
      setLoading(true);
      try {
        const response = await fetch(clip);
        if (!response.ok) throw new Error(String(response.status));
        url.current = URL.createObjectURL(await response.blob());
      } catch {
        failed.current = true;
        setLoading(false);
        return;
      }
      setLoading(false);
      element.src = url.current;
    }
    element.currentTime = 0;
    const rect = image.current?.getBoundingClientRect();
    if (rect && rect.width > 0) setBox({ width: rect.width, height: rect.height });
    setPlaying(true);
    try {
      element.muted = quiet;
      await element.play();
    } catch {
      // Sound may be refused without a tap; then silently, and if not even that, the photo stays.
      try {
        element.muted = true;
        await element.play();
      } catch {
        failed.current = true;
        setPlaying(false);
      }
    }
  }

  function stop() {
    video.current?.pause();
    setPlaying(false);
  }

  const hold = clip
    ? {
        onPointerDown: (event: PointerEvent) => {
          if (event.button !== 0) return;
          const x = event.clientX;
          const y = event.clientY;
          press.current = {
            x,
            y,
            held: false,
            timer: window.setTimeout(() => {
              if (!press.current) return;
              press.current.held = true;
              void play();
            }, 280),
          };
        },
        onPointerMove: (event: PointerEvent) => {
          const p = press.current;
          if (p && !p.held && Math.hypot(event.clientX - p.x, event.clientY - p.y) > 10) {
            window.clearTimeout(p.timer);
            press.current = null;
          }
        },
        onPointerUp: () => release(),
        onPointerCancel: () => release(),
        onContextMenu: (event: MouseEvent) => event.preventDefault(),
        // After a long press, the tap that ends it neither opens the photo nor reaches the page.
        onClickCapture: (event: MouseEvent) => {
          if (!justHeld.current) return;
          justHeld.current = false;
          event.preventDefault();
          event.stopPropagation();
        },
      }
    : {};

  function release() {
    const p = press.current;
    press.current = null;
    if (!p) return;
    window.clearTimeout(p.timer);
    if (p.held) {
      justHeld.current = true;
      stop();
    }
  }

  const still = (
    // eslint-disable-next-line @next/next/no-img-element
    <img
      ref={image}
      src={src}
      alt={alt}
      width={width}
      height={height}
      // Inline, so a frame's own rules (.print img) cannot show it while the clip plays.
      style={playing ? { ...style, display: "none" } : style}
      draggable={clip ? false : undefined}
      className={`${className ?? ""} ${clip ? "select-none [-webkit-touch-callout:none]" : ""}`}
      onMouseEnter={clip ? hoverPlay : undefined}
      {...hold}
    />
  );

  return (
    <>
      {href ? (
        <a href={href} target="_blank" rel="noopener" className={`block ${clip ? "[-webkit-touch-callout:none]" : ""}`} onClickCapture={hold.onClickCapture}>
          {still}
        </a>
      ) : onOpen ? (
        <button
          type="button"
          aria-label={openLabel}
          onPointerDown={(event) => (pressedAt.current = { x: event.clientX, y: event.clientY })}
          onClick={(event) => {
            // A long press played LIVE: the tap that ends it does not open the photo.
            if (justHeld.current) {
              justHeld.current = false;
              return;
            }
            const at = pressedAt.current;
            pressedAt.current = null;
            // event.detail is 0 for Enter or Space: the keyboard always opens it.
            if (event.detail > 0 && at && Math.hypot(event.clientX - at.x, event.clientY - at.y) > 10) return;
            onOpen();
          }}
          className={`${openClassName} cursor-zoom-in ${clip ? "[-webkit-touch-callout:none]" : ""}`}
        >
          {still}
        </button>
      ) : (
        still
      )}
      {clip && (
        <>
          <video
            ref={video}
            poster={src}
            playsInline
            preload="none"
            style={{ ...style, ...(box ? { width: box.width, height: box.height, maxWidth: "none", maxHeight: "none" } : {}), display: playing ? undefined : "none" }}
            aria-hidden="true"
            onEnded={() => setPlaying(false)}
            onPointerUp={() => release()}
            onPointerCancel={() => release()}
            onPointerLeave={() => release()}
            onContextMenu={(event) => event.preventDefault()}
            className={`${className ?? ""} select-none [-webkit-touch-callout:none]`}
          />
          <button
            type="button"
            aria-label={label}
            title={label}
            aria-pressed={playing}
            onClick={(event) => {
              event.preventDefault();
              event.stopPropagation();
              if (playing) stop();
              else void play();
            }}
            className={`absolute z-10 inline-flex items-center gap-1 rounded-full bg-black/45 px-2 py-1 text-[11px] font-semibold tracking-wider text-white backdrop-blur-md hover:bg-black/60 ${badgeClassName}`}
          >
            <svg width="14" height="14" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true" className={loading ? "animate-pulse" : ""}>
              <circle cx="12" cy="12" r="2.6" fill="currentColor" stroke="none" />
              <circle cx="12" cy="12" r="6" />
              <circle cx="12" cy="12" r="9.5" strokeDasharray="1.6 2.2" />
            </svg>
            LIVE
            {/* It can be tapped: ▶ plays, ■ stops. */}
            {playing ? (
              <span aria-hidden="true" className="ms-0.5 inline-block h-[7px] w-[7px] rounded-[1px] bg-current" />
            ) : (
              <svg width="8" height="9" viewBox="0 0 8 9" aria-hidden="true" className="ms-0.5 rtl:-scale-x-100">
                <path d="M0 0.5v8l7.5-4Z" fill="currentColor" />
              </svg>
            )}
          </button>
        </>
      )}
    </>
  );
}
