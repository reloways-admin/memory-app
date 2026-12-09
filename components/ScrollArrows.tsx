"use client";

import { useEffect, useState } from "react";

/** How far from the top or the end before its arrow shows: about a screen and a half. */
const AWAY = 1.5;

/**
 * On a computer, on a long page: an arrow up to the top and one down to the end, in the corner
 * away from the timeline's year rail (components/TimeCanvas.tsx stands at the end). Each shows only
 * when the page goes on that way for more than a screen and a half. Not on a phone, where a flick
 * does it, and not over a window that is open.
 */
export function ScrollArrows({ labels }: { labels: { top: string; end: string } }) {
  const [up, setUp] = useState(false);
  const [down, setDown] = useState(false);

  useEffect(() => {
    let frame = 0;
    const measure = () => {
      frame = 0;
      const screen = window.innerHeight;
      const left = document.documentElement.scrollHeight - screen - window.scrollY;
      setUp(window.scrollY > screen * AWAY);
      setDown(left > screen * AWAY);
    };
    const later = () => {
      if (!frame) frame = window.requestAnimationFrame(measure);
    };
    measure();
    window.addEventListener("scroll", later, { passive: true });
    window.addEventListener("resize", later);
    // A page that grows as it loads (the timeline, a long list) measures again.
    const grow = new ResizeObserver(later);
    grow.observe(document.body);
    return () => {
      window.removeEventListener("scroll", later);
      window.removeEventListener("resize", later);
      grow.disconnect();
      if (frame) window.cancelAnimationFrame(frame);
    };
  }, []);

  const go = (where: "top" | "end") => {
    const smooth = !window.matchMedia("(prefers-reduced-motion: reduce)").matches;
    window.scrollTo({ top: where === "top" ? 0 : document.documentElement.scrollHeight, behavior: smooth ? "smooth" : "auto" });
  };
  if (!up && !down) return null;
  const round =
    "glass grid h-11 w-11 place-items-center rounded-full text-ink shadow-[var(--shadow)] ring-1 ring-line/70 transition-opacity hover:ring-ink/30 disabled:pointer-events-none disabled:opacity-0";
  return (
    <div data-peek-start className="fixed bottom-6 start-6 z-20 hidden flex-col gap-2 min-[1120px]:[@media(pointer:fine)]:flex">
      <button type="button" onClick={() => go("top")} disabled={!up} aria-label={labels.top} title={labels.top} className={round}>
        <Chevron d="m6 15 6-6 6 6" />
      </button>
      <button type="button" onClick={() => go("end")} disabled={!down} aria-label={labels.end} title={labels.end} className={round}>
        <Chevron d="m6 9 6 6 6-6" />
      </button>
    </div>
  );
}

/** Up or down: the same in every language, so not the forward/back chevron that turns with the text. */
function Chevron({ d }: { d: string }) {
  return (
    <svg width="20" height="20" viewBox="0 0 24 24" fill="none" stroke="currentColor" strokeWidth="2" strokeLinecap="round" strokeLinejoin="round" aria-hidden="true">
      <path d={d} />
    </svg>
  );
}
