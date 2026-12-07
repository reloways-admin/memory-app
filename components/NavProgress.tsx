"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useRef, useState } from "react";

const START = "memory:nav-start";
const DONE = "memory:nav-done";

/** For a move that is not a link (a form that goes to another page): the line shows, then goes. */
export function navStarted() {
  window.dispatchEvent(new Event(START));
}
export function navDone() {
  window.dispatchEvent(new Event(DONE));
}

/** The line for a button whose action goes to another page (pending: its transition or form is on its way). */
export function useNavLine(pending: boolean, onDone?: () => void) {
  const started = useRef(false);
  useEffect(() => {
    if (pending) {
      started.current = true;
      navStarted();
    } else if (started.current) {
      started.current = false;
      navDone();
      onDone?.();
    }
  }, [pending, onDone]);
}

/**
 * A thin line at the top while the next page is on its way: a link inside the site was followed and
 * its page has not come yet (the timeline, with all its memories, takes a few seconds). Without it a
 * link seemed to do nothing. It goes when the address changes, or after 20 seconds at the latest.
 */
export function NavProgress({ label }: { label: string }) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const here = search ? `${pathname}?${search}` : pathname;
  const [going, setGoing] = useState(false);
  const [at, setAt] = useState(here);
  // The page arrived: the line goes.
  if (at !== here) {
    setAt(here);
    setGoing(false);
  }

  useEffect(() => {
    let timer: number | undefined;
    const start = () => {
      setGoing(true);
      window.clearTimeout(timer);
      timer = window.setTimeout(() => setGoing(false), 20_000);
    };
    const stop = () => {
      window.clearTimeout(timer);
      setGoing(false);
    };
    // Before the link's own handler (next/link cancels the browser's move and makes its own).
    const click = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank" || link.hasAttribute("download")) return;
      const url = new URL(link.href, window.location.href);
      if (url.origin !== window.location.origin) return;
      if (url.pathname + url.search !== window.location.pathname + window.location.search) start();
    };
    document.addEventListener("click", click, true);
    window.addEventListener(START, start);
    window.addEventListener(DONE, stop);
    return () => {
      document.removeEventListener("click", click, true);
      window.removeEventListener(START, start);
      window.removeEventListener(DONE, stop);
      window.clearTimeout(timer);
    };
  }, []);

  if (!going) return null;
  return (
    <div role="progressbar" aria-label={label} className="pointer-events-none fixed inset-x-0 top-0 z-[70] h-[3px] overflow-hidden">
      <div className="nav-progress h-full w-2/5 rounded-full bg-glow" />
    </div>
  );
}
