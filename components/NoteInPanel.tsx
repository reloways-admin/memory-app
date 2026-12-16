"use client";

import { useRouter } from "next/navigation";
import { useEffect } from "react";
import { peekHref, peekMessage, type PeekMessage } from "@/lib/side-peek";

/**
 * A note's page in the panel beside the timeline (components/SidePeek.tsx), as a memory's page is
 * there (components/UpClose.tsx): it says which note is on show, Esc closes the panel, another
 * memory or note tapped on the timeline comes here, and a link that leads elsewhere opens on the
 * page around the panel. The site's bars belong to that page.
 */
export function NoteInPanel({ id }: { id: string }) {
  const router = useRouter();
  useEffect(() => {
    const origin = window.location.origin;
    const tell = (message: PeekMessage) => window.parent.postMessage(message, origin);
    tell({ type: "peek-at", id: `note-${id}` });
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if (event.key !== "Escape") return;
      event.preventDefault();
      tell({ type: "peek-close" });
    };
    const onClick = (event: MouseEvent) => {
      if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
      const link = (event.target as Element | null)?.closest?.("a[href]");
      if (!(link instanceof HTMLAnchorElement) || link.hasAttribute("download") || (link.target && link.target !== "_self")) return;
      const url = new URL(link.href, window.location.href);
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
    };
    window.addEventListener("keydown", onKey);
    window.addEventListener("click", onClick, true);
    window.addEventListener("message", onMessage);
    return () => {
      window.removeEventListener("keydown", onKey);
      window.removeEventListener("click", onClick, true);
      window.removeEventListener("message", onMessage);
      // Taken somewhere other than a memory or a note: the page goes there instead.
      window.setTimeout(() => {
        if (!/^\/(m|notes)\/[^/]+$/.test(window.location.pathname)) tell({ type: "peek-go", href: window.location.pathname + window.location.search });
      }, 0);
    };
  }, [id, router]);
  return <style>{"[data-chrome]{display:none!important}[data-shell]{padding-bottom:0!important}html{overscroll-behavior:contain}"}</style>;
}
