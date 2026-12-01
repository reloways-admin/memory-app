"use client";

import { useEffect, useRef, useState, type CSSProperties, type MouseEvent, type PointerEvent } from "react";

/**
 * A photo, and when it was a Live Photo, its few moving seconds (lib/import/live-pairs.ts): as on
 * an iPhone, pressing and holding the photo plays them in its place, with sound, and letting go
 * stops them; tapping LIVE plays them once. Without a clip it is just the photo.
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
  label,
  badgeClassName = "start-3 top-3",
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
  /** What LIVE does, for screen readers ("Play the moving photo"). */
  label: string;
  /** Where LIVE sits in the nearest positioned box around the photo. */
  badgeClassName?: string;
}) {
  const video = useRef<HTMLVideoElement>(null);
  const image = useRef<HTMLImageElement>(null);
  const url = useRef<string | null>(null);
  // The photo's size on the screen when the clip starts: the clip takes exactly its place.
  const [box, setBox] = useState<{ width: number; height: number } | null>(null);
  const failed = useRef(false);
  const press = useRef<{ timer: number; x: number; y: number; held: boolean } | null>(null);
  const justHeld = useRef(false);
  const [playing, setPlaying] = useState(false);
  const [loading, setLoading] = useState(false);

  useEffect(
    () => () => {
      if (press.current) window.clearTimeout(press.current.timer);
      if (url.current) URL.revokeObjectURL(url.current);
    },
    [],
  );

  async function play() {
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
      element.muted = false;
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
      {...hold}
    />
  );

  return (
    <>
      {href ? (
        <a href={href} target="_blank" rel="noopener" className={`block ${clip ? "[-webkit-touch-callout:none]" : ""}`} onClickCapture={hold.onClickCapture}>
          {still}
        </a>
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
          </button>
        </>
      )}
    </>
  );
}
