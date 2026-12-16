"use client";

import Link from "next/link";
import type { ReactNode } from "react";
import { OPENING_KEY } from "./UpClose";
import { isNoteId, keepSpot, markReadAll, pageHref, PEEK_EVENT, type PeekAsk } from "@/lib/side-peek";

/**
 * A note or a story among the newest words at the top of the home page, or all of them at its end:
 * it opens as on the timeline. On a computer beside the timeline (components/SidePeek.tsx), the page
 * staying where it is; on a phone its own page, the way back coming here (lib/side-peek.ts: keepSpot).
 * A story opens with all its words at once: its first lines were already read here.
 */
export function OpenWritten({ id, spot, label, className, children }: { id: string; spot: string; label?: string; className: string; children: ReactNode }) {
  return (
    <Link
      id={spot}
      href={pageHref(id)}
      prefetch={false}
      aria-label={label}
      className={className}
      onClick={(event) => {
        if (event.button !== 0 || event.metaKey || event.ctrlKey || event.shiftKey || event.altKey) return;
        const note = isNoteId(id);
        if (!note) markReadAll(id);
        const ask: PeekAsk = { id, from: spot, handled: false };
        window.dispatchEvent(new CustomEvent<PeekAsk>(PEEK_EVENT, { detail: ask }));
        if (ask.handled) {
          event.preventDefault();
          return;
        }
        keepSpot(spot);
        // A memory's page knows it was opened from here: its "out" goes back (components/UpClose.tsx).
        if (!note) {
          try {
            window.sessionStorage.setItem(OPENING_KEY, "1");
          } catch {
            // Without session storage, out goes to the timeline's start.
          }
        }
      }}
    >
      {children}
    </Link>
  );
}
