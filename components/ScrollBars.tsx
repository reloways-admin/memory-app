"use client";

import { usePathname } from "next/navigation";
import { useEffect } from "react";

/**
 * On a phone the menu and the timeline's distances step aside while you scroll down through the
 * memories, and come back on a small scroll up, at the top or at the end of the page, as Safari's
 * own bars do (`html[data-bars="away"]` and `.hide-on-scroll` in app/globals.css). Only a finger or
 * a wheel moves them: a jump the page makes itself (zooming to another distance) leaves them.
 */
export function ScrollBars() {
  const pathname = usePathname();

  // Every page starts with them in sight.
  useEffect(() => {
    delete document.documentElement.dataset.bars;
  }, [pathname]);

  useEffect(() => {
    const root = document.documentElement;
    let last = window.scrollY;
    let touched = 0;
    let frame = 0;
    const moved = () => (touched = performance.now());
    const update = () => {
      frame = 0;
      const y = window.scrollY;
      const atEnd = window.innerHeight + y >= root.scrollHeight - 40;
      if (y < 140 || atEnd || y < last - 8) delete root.dataset.bars;
      else if (y > last + 8 && performance.now() - touched < 700) root.dataset.bars = "away";
      if (Math.abs(y - last) > 8 || y < 140) last = y;
    };
    const onScroll = () => {
      if (!frame) frame = requestAnimationFrame(update);
    };
    window.addEventListener("touchmove", moved, { passive: true });
    window.addEventListener("wheel", moved, { passive: true });
    window.addEventListener("scroll", onScroll, { passive: true });
    return () => {
      window.removeEventListener("touchmove", moved);
      window.removeEventListener("wheel", moved);
      window.removeEventListener("scroll", onScroll);
      cancelAnimationFrame(frame);
      delete root.dataset.bars;
    };
  }, []);

  return null;
}
