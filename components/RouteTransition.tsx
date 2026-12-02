"use client";

import { usePathname, useSearchParams } from "next/navigation";
import { useEffect, useState } from "react";

/**
 * Inner pages slide in like an iPhone's: quickly, from the side, no fade; the top and bottom bars
 * don't move. Going back, the page comes in from the other side. The side follows the language:
 * in Hebrew a page going in moves to the right, in German and English to the left
 * (app/globals.css, .page-in-forward / .page-in-back).
 *
 * Only inner pages move: the ones entered from a main page (a memory, a person, a month, one way
 * of adding…). Between main pages (MAIN below) nothing moves, as between an app's tabs.
 *
 * How the move is read: a link with data-nav="back" (BackButton) or the browser's back is "back",
 * every other link inside the app is "forward"; between two main pages it is "tab". The choice sits
 * on <html data-nav> until the next page shows.
 */
const MAIN = new Set(["/", "/wall", "/people", "/places", "/shows", "/ask", "/add"]);
const isMain = (pathname: string, search: string) => MAIN.has(pathname) && !(pathname === "/add" && search.length > 1);

type Nav = "forward" | "back" | "tab";
let steps = 0;
let listening = false;
let here = { pathname: "", search: "" };

function setNav(value: Nav) {
  document.documentElement.dataset.nav = value;
}

function listen() {
  if (listening) return;
  listening = true;
  document.addEventListener(
    "click",
    (event) => {
      if (event.defaultPrevented || event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]") as HTMLAnchorElement | null;
      if (!link || link.target === "_blank") return;
      const url = new URL(link.href, location.href);
      if (url.origin !== location.origin) return;
      const between = isMain(url.pathname, url.search) && isMain(location.pathname, location.search);
      setNav(between || link.dataset.nav === "tab" ? "tab" : link.dataset.nav === "back" ? "back" : "forward");
    },
    true,
  );
  // The browser's back (and BackButton): the address has already changed, so compare with where we were.
  window.addEventListener("popstate", () =>
    setNav(isMain(location.pathname, location.search) && isMain(here.pathname, here.search) ? "tab" : "back"),
  );
}

/** Whether there is a page to go back to inside the app (BackButton: back, or to the page above). */
export function canGoBack(): boolean {
  return steps > 0;
}

export function RouteTransition({ children }: { children: React.ReactNode }) {
  const pathname = usePathname();
  const search = useSearchParams().toString();
  const key = search ? `${pathname}?${search}` : pathname;
  const [shown, setShown] = useState<{ key: string; motion: string }>({ key, motion: "" });

  // A new page: read how we got here once, as it first shows.
  if (shown.key !== key) {
    // A move that animates itself (data-vt: the timeline's "Up close", components/UpClose.tsx) gets no slide.
    const nav = typeof document === "undefined" || document.documentElement.dataset.vt ? "" : document.documentElement.dataset.nav;
    setShown({ key, motion: nav === "forward" ? "page-in-forward" : nav === "back" ? "page-in-back" : "" });
  }

  useEffect(listen, []);
  useEffect(() => {
    if (document.documentElement.dataset.nav === "back") steps = Math.max(0, steps - 1);
    else if (document.documentElement.dataset.nav) steps++;
    here = { pathname: location.pathname, search: location.search };
    delete document.documentElement.dataset.nav;
    delete document.documentElement.dataset.vt;
  }, [key]);

  return (
    <div key={shown.key} className={shown.motion || undefined}>
      {children}
    </div>
  );
}
