"use client";

import { useEffect, useRef, useState } from "react";

/** Live Photo seconds already fetched, by address: fetched whole once (Safari plays a file fetched that way: components/LivePhoto.tsx). */
const fetched = new Map<string, Promise<string | null>>();

export function liveClipUrl(clip: string): Promise<string | null> {
  let found = fetched.get(clip);
  if (!found) {
    found = fetch(clip)
      .then(async (response) => (response.ok ? URL.createObjectURL(await response.blob()) : null))
      .catch(() => null);
    fetched.set(clip, found);
  }
  return found;
}

/** A computer with a mouse: hovering means something there (a phone keeps pressing and holding). */
export function canHover(): boolean {
  return typeof window !== "undefined" && window.matchMedia("(hover: hover) and (pointer: fine)").matches;
}

/**
 * Over a photo that was a Live Photo, on a computer: the mouse resting on it plays its few seconds
 * once, silently, in its place, and then the photo is back (at every distance of the
 * timeline and the choosing pages). A small LIVE says which photos move. It sits over the photo
 * inside whatever opens it, so a click still opens it.
 */
export function HoverLive({ clip, badge = true }: { clip: string | null | undefined; badge?: boolean }) {
  const [src, setSrc] = useState<string | null>(null);
  const timer = useRef<number | null>(null);
  const inside = useRef(false);
  useEffect(
    () => () => {
      if (timer.current) window.clearTimeout(timer.current);
    },
    [],
  );
  if (!clip) return null;

  const enter = () => {
    if (!canHover()) return;
    inside.current = true;
    // A moment's rest first: moving across a grid doesn't fetch every clip on the way.
    timer.current = window.setTimeout(async () => {
      const url = await liveClipUrl(clip);
      if (url && inside.current) setSrc(url);
    }, 250);
  };
  const leave = () => {
    inside.current = false;
    if (timer.current) window.clearTimeout(timer.current);
    setSrc(null);
  };

  return (
    <span className="absolute inset-0" onMouseEnter={enter} onMouseLeave={leave}>
      {src && (
        <video
          src={src}
          muted
          playsInline
          autoPlay
          aria-hidden="true"
          onEnded={() => setSrc(null)}
          onError={() => setSrc(null)}
          className="h-full w-full object-cover"
        />
      )}
      {badge && (
        <span aria-hidden="true" className="pointer-events-none absolute end-1.5 top-1.5 rounded-full bg-black/45 px-1.5 py-0.5 text-[9px] font-semibold tracking-wider text-white backdrop-blur-md">
          LIVE
        </span>
      )}
    </span>
  );
}
