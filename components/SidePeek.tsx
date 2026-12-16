"use client";

import { useRouter } from "next/navigation";
import { useEffect, useRef, useState } from "react";
import { isNoteId, peekHref, peekMessage, type PeekMessage } from "@/lib/side-peek";
import { ExpandIcon } from "./Icons";

/**
 * A memory beside the timeline, on a computer: a panel at the start of the reading direction (the
 * right in Hebrew, the left in German and English), or at its end (`side`, beside a slideshow's
 * photos to choose from), under the site's bar. Nothing darkens: the
 * timeline steps aside (app/globals.css, html[data-peek]) and stays whole and in use beside it; a tap
 * on another memory shows that one here. The panel holds the memory's own page in its narrow form
 * (lib/side-peek.ts), so everything on it works as there: the arrows, hearts, comments. "Full page"
 * opens it as before; ×, Esc, or Esc inside the panel close it. A note written to them opens here too,
 * on its own page (app/notes/[id]), with "See it on the wall" (`wall`) instead of "Full page".
 */
export function SidePeek({
  id,
  ask,
  labels,
  onClose,
  onFull,
  onAt,
  side = "start",
}: {
  /** The memory asked for (the last one tapped on the timeline). */
  id: string;
  /** Counts the taps: the same memory asked for again is shown again (after moving away from it in the panel). */
  ask: number;
  labels: { title: string; close: string; full: string; opening: string; wall?: string };
  onClose: () => void;
  /** Open this memory as a full page (the one on show, which may be one moved to inside the panel). */
  onFull: (id: string) => void;
  /** The memory on show now, to mark it on the timeline. */
  onAt: (id: string) => void;
  /** Which edge it opens at: the start of the reading direction, or its end. */
  side?: "start" | "end";
}) {
  const router = useRouter();
  const frameRef = useRef<HTMLIFrameElement>(null);
  // The frame's first address; later memories go by message, so they come as fast as inside the page.
  const [first] = useState(() => peekHref(id));
  const [opening, setOpening] = useState(true);
  // What is on show (a memory or a note), for the bar's words.
  const [at, setAt] = useState(id);
  const ready = useRef(false);
  const shown = useRef(id);
  const firstAsk = useRef(ask);
  const calls = useRef({ onClose, onFull, onAt });
  useEffect(() => {
    calls.current = { onClose, onFull, onAt };
  });

  const send = (message: PeekMessage) => frameRef.current?.contentWindow?.postMessage(message, window.location.origin);

  // The timeline makes room while the panel is open.
  useEffect(() => {
    const root = document.documentElement;
    root.dataset.peek = side === "end" ? "end" : "open";
    return () => {
      delete root.dataset.peek;
    };
  }, [side]);

  // Another memory tapped on the timeline: the panel moves to it.
  useEffect(() => {
    if (ask === firstAsk.current || id === shown.current) return;
    shown.current = id;
    if (ready.current) send({ type: "peek-open", id });
    // Not here yet: its first page is replaced (replace: no step is added to the way back).
    else frameRef.current?.contentWindow?.location.replace(peekHref(id));
  }, [id, ask]);

  // What the panel says: which memory is on show, close, or go somewhere on the page.
  useEffect(() => {
    const onMessage = (event: MessageEvent) => {
      if (event.origin !== window.location.origin || event.source !== frameRef.current?.contentWindow) return;
      const message = peekMessage(event.data);
      if (!message) return;
      if (message.type === "peek-at") {
        ready.current = true;
        shown.current = message.id;
        setAt(message.id);
        setOpening(false);
        calls.current.onAt(message.id);
      } else if (message.type === "peek-close") calls.current.onClose();
      else if (message.type === "peek-go") {
        calls.current.onClose();
        router.push(message.href);
      }
    };
    window.addEventListener("message", onMessage);
    return () => window.removeEventListener("message", onMessage);
  }, [router]);

  // On the page: Esc closes the panel (before the timeline's own keys), ← → move through time in it.
  useEffect(() => {
    const onKey = (event: KeyboardEvent) => {
      const target = event.target as HTMLElement | null;
      if (target && (target.isContentEditable || /^(INPUT|TEXTAREA|SELECT)$/.test(target.tagName))) return;
      if (event.metaKey || event.ctrlKey || event.altKey) return;
      if (event.key === "Escape") calls.current.onClose();
      else if (event.key === "ArrowLeft" || event.key === "ArrowRight") send({ type: "peek-key", key: event.key });
      else return;
      event.preventDefault();
      event.stopImmediatePropagation();
    };
    window.addEventListener("keydown", onKey, true);
    return () => window.removeEventListener("keydown", onKey, true);
  }, []);

  return (
    <aside
      aria-label={labels.title}
      data-side={side}
      className={`side-peek fixed bottom-0 top-[57px] z-40 flex flex-col border-line bg-paper shadow-[var(--shadow-lift)] ${side === "end" ? "end-0 border-s" : "start-0 border-e"}`}
    >
      <div className="flex h-12 shrink-0 items-center gap-1 border-b border-line/70 px-2">
        <button
          type="button"
          onClick={() => calls.current.onClose()}
          aria-label={labels.close}
          title={labels.close}
          className="grid h-9 w-9 place-items-center rounded-full text-2xl leading-none text-soft hover:bg-raised hover:text-ink"
        >
          ×
        </button>
        <button
          type="button"
          onClick={() => calls.current.onFull(shown.current)}
          className="ms-auto inline-flex items-center gap-1.5 rounded-full px-3 py-1.5 text-sm font-medium text-soft hover:bg-raised hover:text-ink"
        >
          <ExpandIcon size={16} />
          {isNoteId(at) && labels.wall ? labels.wall : labels.full}
        </button>
      </div>
      <div className="relative min-h-0 flex-1">
        <iframe ref={frameRef} src={first} title={labels.title} className="block h-full w-full border-0 bg-paper" />
        {opening && (
          <div className="absolute inset-0 grid place-items-center bg-paper">
            <span className="text-sm text-soft">{labels.opening}</span>
          </div>
        )}
      </div>
    </aside>
  );
}
